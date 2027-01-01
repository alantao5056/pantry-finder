import { Response } from 'express';
import {
  CLAIM_EXPLANATION_MAX,
  CLAIM_JOB_TITLE_MAX,
  CLAIM_PHONE_MAX,
  isClaimRelationship,
} from '@pantry-finder/shared';
import { AuthedRequest } from '../middleware/auth.middleware';
import { PantryClaimService } from '../services/pantry-claim.service';
import { InvalidUpdateError, PantryUpdateService } from '../services/pantry-update.service';
import { ReviewError } from '../services/review.service';
import { parseUpdateDraft } from '../utils/pantry-update.util';
import { str } from '../utils/validation.util';

const claimService = new PantryClaimService();
const updateService = new PantryUpdateService();

const ERRORS: Partial<Record<ReviewError['code'], { status: number; error: string }>> = {
  not_found: { status: 404, error: 'Not found.' },
  already_claimed: { status: 409, error: 'You already have a claim on this pantry. See My Pantries for its status.' },
  claim_ended: { status: 409, error: 'This claim is not active.' },
  changed: { status: 409, error: 'This pantry changed while you were editing. Reload the page and try again.' },
  no_changes: { status: 400, error: "You haven't changed anything yet." },
  not_pending: { status: 409, error: 'This update has already been reviewed or withdrawn.' },
};

const isDocId = (id: string) => id !== '' && !id.includes('/');

export class ClaimsController {
  public async list(req: AuthedRequest, res: Response): Promise<void> {
    const user = req.user!.sub;
    const [claims, updates] = await Promise.all([claimService.listMine(user), updateService.listMine(user)]);
    res.json({ claims, updates });
  }

  public async submit(req: AuthedRequest, res: Response): Promise<void> {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const pantryId = str(body.pantryId, 200);
    const relationship = body.relationship;
    const jobTitle = str(body.jobTitle, CLAIM_JOB_TITLE_MAX);
    const phone = str(body.phone, CLAIM_PHONE_MAX);
    const explanation = str(body.explanation, CLAIM_EXPLANATION_MAX);

    const missing: string[] = [];
    if (!isDocId(pantryId)) missing.push('pantryId');
    if (!isClaimRelationship(relationship)) missing.push('relationship');
    if (!jobTitle) missing.push('jobTitle');
    if (phone.replace(/\D/g, '').length < 10) missing.push('phone');
    if (!explanation) missing.push('explanation');
    if (missing.length > 0 || !isClaimRelationship(relationship)) {
      res.status(400).json({ error: 'Missing or invalid required fields.', fields: missing });
      return;
    }

    await this.handleErrors(res, async () => {
      const id = await claimService.submit(req.user!.sub, { pantryId, relationship, jobTitle, phone, explanation });
      res.status(201).json({ ok: true, id });
    });
  }

  public async end(req: AuthedRequest, res: Response): Promise<void> {
    await this.handleErrors(res, async () => {
      await claimService.endOwn(String(req.params.id), req.user!.sub);
      res.json({ ok: true });
    });
  }

  public async getUpdate(req: AuthedRequest, res: Response): Promise<void> {
    await this.handleErrors(res, async () => {
      res.json(await updateService.getForm(String(req.params.id), req.user!.sub));
    });
  }

  public async submitUpdate(req: AuthedRequest, res: Response): Promise<void> {
    const body = (req.body ?? {}) as Record<string, unknown>;
    await this.handleErrors(res, async () => {
      await updateService.submit(String(req.params.id), req.user!.sub, {
        draft: parseUpdateDraft(body.draft),
        baseUpdatedAt: str(body.baseUpdatedAt, 40) || undefined,
      });
      res.json({ ok: true });
    });
  }

  public async withdrawUpdate(req: AuthedRequest, res: Response): Promise<void> {
    await this.handleErrors(res, async () => {
      await updateService.withdraw(String(req.params.id), req.user!.sub);
      res.json({ ok: true });
    });
  }

  private async handleErrors(res: Response, fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (err) {
      if (err instanceof InvalidUpdateError) {
        res.status(400).json({ error: 'Some fields are missing or invalid.', fields: err.fields });
        return;
      }
      const known = err instanceof ReviewError ? ERRORS[err.code] : undefined;
      if (!known) throw err;
      res.status(known.status).json({ error: known.error });
    }
  }
}
