/**
 * Per-pantry crawl logic (docs/crawler-design.md, M2: single-pantry sites).
 *
 *   targets with no mapping  → LLM proposes regions → `new_mapping` review,
 *                              or with auto-apply confirmed at once when the
 *                              site is clearly the pantry's (auto-apply.ts)
 *   active mappings          → re-read region → unchanged text is skipped;
 *                              otherwise parse (extraction cache, else LLM) and
 *                              apply automatically, unless a guardrail trips
 *   needs_recheck mappings   → same, but every change goes to review
 *
 * In dry-run mode nothing is written; decisions are printed instead.
 */
import { Timestamp, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import {
  parseTarget,
  pruneUndefined,
  type MappingTarget,
  type SuspiciousReason,
  type TargetValue,
} from '@pantry-finder/shared';
import {
  COLLECTIONS,
  PantryWriteError,
  confirmedMappingDocs,
  mappingId,
  planFieldUpdates,
  rawHash,
  sourceId,
  writeFieldUpdates,
  type CrawlSourceDocument,
  type ExtractionCacheDocument,
  type FieldMappingDocument,
  type FieldUpdate,
  type PantryDocument,
  type ReviewItemDocument,
} from '@pantry-finder/shared/firestore';
import { checkAddress } from './address.js';
import { autoApplyBlockers } from './auto-apply.js';
import { checkPhone } from './phone.js';
import type { Fetcher } from './fetch/fetcher.js';
import { errorMessage, hostOf, siteOf } from './fetch/fetcher.js';
import type { Extractor, PantryContext, Usage } from './extract/Extractor.js';
import { suspiciousReasons } from './guardrails.js';
import type { Logger } from './logger.js';
import type { SiteCache } from './site-cache.js';
import { locateRegion } from './page/locate.js';
import {
  contentHash,
  loadPage,
  loadSite,
  normalizeWebsite,
  pagesForExtraction,
  toCandidates,
  type LoadedPage,
} from './site.js';

export type StoredPantry = Omit<PantryDocument, 'id'>;

export interface RunStats {
  fetched: number;
  failed: number;
  autoUpdated: number;
  reviewItemsCreated: number;
  skippedUnchanged: number;
  llmCalls: number;
  inputTokens: number;
  outputTokens: number;
  errors: string[];
}

export function emptyStats(): RunStats {
  return {
    fetched: 0,
    failed: 0,
    autoUpdated: 0,
    reviewItemsCreated: 0,
    skippedUnchanged: 0,
    llmCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    errors: [],
  };
}

const MAX_ERRORS = 100;

/** Targets the crawler looks for on a pantry. `website` is only ever changed through review. */
export function targetsFor(p: StoredPantry): MappingTarget[] {
  return [
    'phone',
    'email',
    'contactName',
    'aboutUs',
    'notes',
    'schedules',
    ...(p.services ?? []).flatMap((_s, i) => [`services.${i}.schedules`, `services.${i}.notes`] as MappingTarget[]),
  ];
}

export function pantryContext(p: StoredPantry, targets: MappingTarget[]): PantryContext {
  return {
    name: p.name,
    city: p.city,
    state: p.state,
    services: (p.services ?? []).map((s, i) => ({ index: i, name: s.name, category: s.categoryDescription })),
    targets,
  };
}

/** Crawler-only bookkeeping fields stored on a homepage's `crawl_sources` doc. */
type HomeMarkers = { proposalHash?: string; redirectReviewedUrl?: string };

export class PantryCrawler {
  constructor(
    private readonly db: Firestore,
    private readonly fetcher: Fetcher,
    private readonly extractor: Extractor,
    private readonly runId: string | null,
    private readonly apply: boolean,
    /** Confirm first-visit proposals without review where auto-apply.ts allows it. */
    private readonly autoApply: boolean,
    readonly stats: RunStats,
    private readonly siteCache: SiteCache,
    private readonly logger: Logger,
  ) {}

  async process(id: string, pantry: StoredPantry): Promise<void> {
    try {
      await this.processInner(id, pantry);
    } catch (err) {
      this.error(id, errorMessage(err));
    }
    // Stamped on failures too, so a dead site moves to the back of the crawl
    // queue (select.ts) instead of taking a slot in every run. A pantry outside
    // the crawl queue (a `--pantry` run) stays outside it.
    if (this.apply && pantry.lastCrawledAt !== undefined) {
      try {
        await this.db.runTransaction(async (tx) => {
          const ref = this.db.collection(COLLECTIONS.pantries).doc(id);
          // A claim approved mid-run took it out of the queue.
          if (!(await tx.get(ref)).get('claimed')) tx.update(ref, { lastCrawledAt: Timestamp.now() });
        });
      } catch (err) {
        this.error(id, `lastCrawledAt: ${errorMessage(err)}`);
      }
    }
  }

  private async processInner(id: string, pantry: StoredPantry): Promise<void> {
    const website = normalizeWebsite(pantry.website ?? '');
    if (!website) return this.error(id, `Unusable website ${JSON.stringify(pantry.website)}`);

    const mappingSnap = await this.db.collection(COLLECTIONS.fieldMappings).where('pantryId', '==', id).get();
    const mappings = new Map(
      mappingSnap.docs.map((d) => [(d.data() as FieldMappingDocument).target, { id: d.id, ...(d.data() as FieldMappingDocument) }]),
    );

    const home = await loadPage(this.fetcher, website);
    const homeSource = await this.recordHome(home);
    if (!home.page) {
      this.stats.failed++;
      return this.error(id, `${website}: ${home.fetch.error ?? 'no content'}`);
    }
    this.stats.fetched++;
    if (home.page.looksJsRendered) {
      return this.log(id, `${website} looks JS-rendered; marked needsBrowser, skipped`);
    }

    if (siteOf(home.fetch.finalUrl) !== siteOf(website)) {
      await this.redirectReview(id, pantry, website, home, homeSource);
    }

    // Pages fetched for this pantry, by URL, so mappings reuse them.
    const pages = new Map<string, LoadedPage>([
      [home.url, home],
      [home.fetch.finalUrl, home],
    ]);

    const hasPendingProposal = [...mappings.values()].some((m) => m.status === 'proposed');
    const unmapped = targetsFor(pantry).filter((t) => !mappings.has(t));
    if (unmapped.length && !hasPendingProposal) {
      await this.propose(id, pantry, website, home, homeSource, unmapped, pages);
    }

    for (const m of mappings.values()) {
      if (m.status !== 'active' && m.status !== 'needs_recheck') continue;
      await this.refresh(id, pantry, m, pages);
    }
  }

  // ---- first visit: propose mappings ----

  private async propose(
    id: string,
    pantry: StoredPantry,
    website: string,
    home: LoadedPage,
    homeSource: HomeMarkers,
    targets: MappingTarget[],
    pages: Map<string, LoadedPage>,
  ): Promise<void> {
    const site = await loadSite(this.fetcher, home);
    for (const p of site.slice(1)) {
      pages.set(p.url, p);
      pages.set(p.fetch.finalUrl, p);
      await this.recordSource(p);
    }
    const forLlm = pagesForExtraction(site);
    const hash = contentHash(forLlm, targets);
    if (homeSource.proposalHash === hash) {
      return this.log(id, 'site unchanged since last proposal; not re-proposing');
    }

    const ctx = pantryContext(pantry, targets);
    const { proposals: raw, addresses, phones, usage } = await this.extractor.proposeMappings(forLlm, ctx);
    this.countLlm(usage);
    const proposals = toCandidates(site, raw);
    const addressCheck = checkAddress(pantry, addresses);
    const phoneCheck = checkPhone(pantry, phones);
    const checks = `address ${addressCheck.status}; phone ${phoneCheck?.status ?? 'none stored'}`;
    // null = auto-apply is off (or there is nothing to apply); empty = confirm without review.
    const blockers =
      this.autoApply && proposals.length ? autoApplyBlockers(pantry, proposals, addressCheck, phoneCheck) : null;
    const held = blockers?.length ? `; not auto-applied (${blockers.join('; ')})` : '';

    if (!this.apply) {
      const found = [...addresses, ...phones].map((v) => JSON.stringify(v)).join(', ');
      this.log(id, `${checks}${found ? ` — ${found}` : ''}`);
      this.log(id, `would ${blockers?.length === 0 ? 'auto-apply' : 'propose'} ${proposals.length} target(s)${held}:`);
      for (const p of proposals) {
        const c = p.candidates[0];
        this.logger.info(`    ${p.target} ← ${JSON.stringify(c.value).slice(0, 160)}${c.uncertain ? ' (uncertain)' : ''}\n      ${c.url} :: ${c.textAnchor ?? c.selector}`);
      }
      return;
    }

    const now = Timestamp.now();
    const sourceRef = this.db.collection(COLLECTIONS.crawlSources).doc(sourceId(home.url));
    const pending: ReviewItemDocument = {
      type: 'new_mapping',
      status: 'pending',
      title: pantry.name,
      subtitle: `${pantry.city}, ${pantry.state} · ${hostOf(website)}`,
      pantryId: id,
      ...(this.runId ? { runId: this.runId } : {}),
      newMapping: { website, fetchedAt: now, proposals, addressCheck, phoneCheck },
      createdAt: now,
    };

    if (blockers?.length === 0) {
      const changed = await this.autoConfirm(id, pantry, pending, sourceRef, hash);
      if (changed !== null) return this.log(id, `auto-applied ${proposals.length} target(s), ${changed} changed; ${checks}`);
    }

    const batch = this.db.batch();
    batch.set(sourceRef, { proposalHash: hash }, { merge: true });
    if (proposals.length) {
      const itemRef = this.db.collection(COLLECTIONS.reviewItems).doc();
      const item = pending;
      batch.create(itemRef, pruneUndefined(item));
      for (const p of proposals) {
        const mapping: FieldMappingDocument = {
          pantryId: id,
          target: p.target,
          status: 'proposed',
          reviewItemId: itemRef.id,
          updatedAt: now,
        };
        batch.set(this.db.collection(COLLECTIONS.fieldMappings).doc(mappingId(id, p.target)), mapping);
      }
      this.stats.reviewItemsCreated++;
    }
    await batch.commit();
    this.log(id, `proposed ${proposals.length} target(s); ${checks}${held}`);
  }

  /**
   * Auto-apply: confirms each target's top candidate as an admin confirming
   * the review would — active mappings, extraction cache, pantry update with
   * change-log entries — and files the review item already approved, so the
   * decision stays visible in the admin.
   * @returns Number of pantry fields changed; null if the pantry is gone or was just claimed.
   */
  private async autoConfirm(
    id: string,
    pantry: StoredPantry,
    pending: ReviewItemDocument,
    sourceRef: DocumentReference,
    proposalHash: string,
  ): Promise<number | null> {
    const { proposals } = pending.newMapping!;
    const itemRef = this.db.collection(COLLECTIONS.reviewItems).doc();
    // Re-read inside a transaction so a concurrent admin edit isn't overwritten blindly.
    const changed = await this.db.runTransaction(async (tx) => {
      const pantryRef = this.db.collection(COLLECTIONS.pantries).doc(id);
      const snap = await tx.get(pantryRef);
      if (!snap.exists) return null;
      const fresh = snap.data() as StoredPantry;
      if (fresh.claimed) return null;
      const now = Timestamp.now();

      const updates: FieldUpdate[] = [];
      const confirmed: Partial<Record<MappingTarget, number | null>> = {};
      for (const p of proposals) {
        const candidate = p.candidates[0];
        const ref = this.db.collection(COLLECTIONS.fieldMappings).doc(mappingId(id, p.target));
        const { hash, mapping, cache } = confirmedMappingDocs({
          pantryId: id,
          target: p.target,
          candidate,
          value: candidate.value,
          reviewItemId: itemRef.id,
          confirmedBy: 'crawler',
          now,
        });
        tx.set(ref, mapping);
        tx.set(this.db.collection(COLLECTIONS.extractionCache).doc(hash), cache);
        updates.push({ target: p.target, value: candidate.value, mappingId: ref.id });
        confirmed[p.target] = 0;
      }

      const plan = planFieldUpdates(fresh, updates);
      writeFieldUpdates(tx, this.db, pantryRef, fresh, plan, {
        source: 'crawler',
        actor: 'crawler',
        now,
        runId: this.runId ?? undefined,
        reviewItemId: itemRef.id,
      });
      const item: ReviewItemDocument = {
        ...pending,
        status: 'approved',
        newMapping: { ...pending.newMapping!, confirmed, confirmedAddress: null },
        resolvedAt: now,
        resolvedBy: 'crawler',
      };
      tx.create(itemRef, pruneUndefined(item));
      tx.set(sourceRef, { proposalHash }, { merge: true });
      return plan.length;
    });
    if (changed === null) return null;
    this.stats.autoUpdated += changed;
    if (changed) await this.siteCache.invalidate({ id, state: pantry.state, city: pantry.city });
    return changed;
  }

  // ---- later visits: refresh confirmed mappings ----

  private async refresh(
    id: string,
    pantry: StoredPantry,
    m: FieldMappingDocument & { id: string },
    pages: Map<string, LoadedPage>,
  ): Promise<void> {
    if (!m.url) return;
    let loaded = pages.get(m.url);
    if (!loaded) {
      loaded = await loadPage(this.fetcher, m.url);
      pages.set(m.url, loaded);
      await this.recordSource(loaded);
    }
    if (!loaded.page) {
      // A failed fetch isn't a broken mapping; try again next run.
      return this.error(id, `${m.target}: ${m.url}: ${loaded.fetch.error ?? 'no content'}`);
    }

    const region = locateRegion(loaded.page, m.selector, m.textAnchor);
    if (!region) {
      this.error(id, `${m.target}: region not found on ${m.url}; mapping marked broken`);
      if (this.apply) await this.updateMapping(m.id, { status: 'broken' });
      return;
    }

    const kind = parseTarget(m.target)?.kind === 'schedules' ? 'schedules' : 'text';
    const hash = rawHash(kind, region.rawText);
    if (hash === m.lastRawHash) {
      this.stats.skippedUnchanged++;
      return;
    }

    // A confirmed parse of identical text is reused; otherwise ask the LLM.
    let value: TargetValue;
    let uncertain = false;
    const cached = await this.db.collection(COLLECTIONS.extractionCache).doc(hash).get();
    if (cached.exists) {
      value = (cached.data() as ExtractionCacheDocument).value;
    } else {
      const parsed = await this.extractor.parseRegion(m.target, region.rawText, pantryContext(pantry, [m.target]));
      this.countLlm(parsed.usage);
      value = parsed.value;
      uncertain = parsed.uncertain;
    }

    let plan;
    try {
      plan = planFieldUpdates(pantry, [{ target: m.target, value, mappingId: m.id }]);
    } catch (err) {
      if (err instanceof PantryWriteError && err.code === 'bad_target') {
        this.error(id, `${m.target}: ${err.message}; mapping marked broken`);
        if (this.apply) await this.updateMapping(m.id, { status: 'broken' });
        return;
      }
      throw err;
    }
    if (plan.length === 0) {
      if (this.apply) await this.updateMapping(m.id, { lastRawHash: hash });
      return;
    }

    const change = plan[0];
    const reasons: SuspiciousReason[] = suspiciousReasons(m.target, change.oldValue, change.newValue, region.rawText, uncertain);
    if (m.status === 'needs_recheck') reasons.push('needs_recheck');

    if (reasons.length) {
      this.log(id, `${m.target}: held for review (${reasons.join(', ')})`);
      if (!this.apply) return;
      const now = Timestamp.now();
      const batch = this.db.batch();
      const item: ReviewItemDocument = {
        type: 'suspicious_value',
        status: 'pending',
        title: pantry.name,
        subtitle: `${m.target} · ${pantry.city}, ${pantry.state}`,
        pantryId: id,
        ...(this.runId ? { runId: this.runId } : {}),
        suspicious: {
          target: m.target,
          mappingId: m.id,
          url: loaded.fetch.finalUrl,
          rawText: region.rawText,
          rawHash: hash,
          reasons,
          oldValue: change.oldValue ?? (kind === 'schedules' ? [] : ''),
          newValue: change.newValue,
        },
        createdAt: now,
      };
      batch.create(this.db.collection(COLLECTIONS.reviewItems).doc(), pruneUndefined(item));
      batch.update(this.db.collection(COLLECTIONS.fieldMappings).doc(m.id), { lastRawHash: hash, updatedAt: now });
      await batch.commit();
      this.stats.reviewItemsCreated++;
      return;
    }

    if (!this.apply) {
      this.log(id, `${m.target}: would update ${JSON.stringify(change.oldValue).slice(0, 80)} → ${JSON.stringify(change.newValue).slice(0, 80)}`);
      return;
    }

    // Re-read inside a transaction so a concurrent admin edit isn't overwritten blindly.
    const applied = await this.db.runTransaction(async (tx) => {
      const pantryRef = this.db.collection(COLLECTIONS.pantries).doc(id);
      const snap = await tx.get(pantryRef);
      if (!snap.exists) return 0;
      const fresh = snap.data() as StoredPantry;
      if (fresh.claimed) return 0;
      const freshPlan = planFieldUpdates(fresh, [{ target: m.target, value, mappingId: m.id }]);
      const now = Timestamp.now();
      writeFieldUpdates(tx, this.db, pantryRef, fresh, freshPlan, {
        source: 'crawler',
        actor: 'crawler',
        now,
        runId: this.runId ?? undefined,
      });
      tx.update(this.db.collection(COLLECTIONS.fieldMappings).doc(m.id), { lastRawHash: hash, updatedAt: now });
      return freshPlan.length;
    });
    this.stats.autoUpdated += applied;
    if (applied) {
      this.log(id, `${m.target}: updated`);
      await this.siteCache.invalidate({ id, state: pantry.state, city: pantry.city });
    }
  }

  // ---- website moved to another site ----

  private async redirectReview(
    id: string,
    pantry: StoredPantry,
    website: string,
    home: LoadedPage,
    homeSource: HomeMarkers,
  ): Promise<void> {
    const newUrl = home.fetch.finalUrl;
    if (homeSource.redirectReviewedUrl === newUrl) return;
    const reasons: SuspiciousReason[] = ['redirect'];
    this.log(id, `website redirects to ${newUrl}; held for review`);
    if (!this.apply) return;
    const now = Timestamp.now();
    const batch = this.db.batch();
    const item: ReviewItemDocument = {
      type: 'suspicious_value',
      status: 'pending',
      title: pantry.name,
      subtitle: `website · ${pantry.city}, ${pantry.state}`,
      pantryId: id,
      ...(this.runId ? { runId: this.runId } : {}),
      suspicious: {
        target: 'website',
        url: website,
        rawText: `${website} redirects to ${newUrl}`,
        reasons,
        oldValue: pantry.website ?? '',
        newValue: newUrl,
      },
      createdAt: now,
    };
    batch.create(this.db.collection(COLLECTIONS.reviewItems).doc(), pruneUndefined(item));
    batch.set(
      this.db.collection(COLLECTIONS.crawlSources).doc(sourceId(home.url)),
      { redirectReviewedUrl: newUrl },
      { merge: true },
    );
    await batch.commit();
    this.stats.reviewItemsCreated++;
  }

  // ---- bookkeeping ----

  /**
   * Writes a fetched page's `crawl_sources` doc (apply mode), without reading
   * it: fields not written — `needsBrowser` after a failed fetch, the homepage
   * markers — keep their stored values through the merge.
   */
  private async recordSource(loaded: LoadedPage): Promise<void> {
    if (!this.apply) return;
    const doc: CrawlSourceDocument = {
      url: loaded.url,
      host: hostOf(loaded.url),
      ...(loaded.page ? { needsBrowser: loaded.page.looksJsRendered } : {}),
      robotsAllowed: loaded.fetch.robotsAllowed,
      lastFetchedAt: Timestamp.now(),
      lastStatus: loaded.fetch.status,
      finalUrl: loaded.fetch.finalUrl,
      ...(loaded.fetch.error ? { lastError: loaded.fetch.error } : {}),
    };
    await this.db.collection(COLLECTIONS.crawlSources).doc(sourceId(loaded.url)).set(doc, { merge: true });
  }

  /** `recordSource` for the homepage, also returning the markers stored on it before this fetch. */
  private async recordHome(home: LoadedPage): Promise<HomeMarkers> {
    const prev = (await this.db.collection(COLLECTIONS.crawlSources).doc(sourceId(home.url)).get()).data() as
      | HomeMarkers
      | undefined;
    await this.recordSource(home);
    return { proposalHash: prev?.proposalHash, redirectReviewedUrl: prev?.redirectReviewedUrl };
  }

  private async updateMapping(id: string, fields: Partial<FieldMappingDocument>): Promise<void> {
    await this.db.collection(COLLECTIONS.fieldMappings).doc(id).update({ ...fields, updatedAt: Timestamp.now() });
  }

  private countLlm(usage: Usage): void {
    this.stats.llmCalls++;
    this.stats.inputTokens += usage.inputTokens;
    this.stats.outputTokens += usage.outputTokens;
  }

  private log(id: string, message: string): void {
    this.logger.info(`  ${id}: ${message}`);
  }

  private error(id: string, message: string): void {
    this.logger.warn(`  ${id}: ERROR ${message}`);
    this.stats.errors.push(`${id}: ${message}`);
    if (this.stats.errors.length > MAX_ERRORS) this.stats.errors.shift();
  }
}

