/**
 * One-off migration: `hearts` docs from `heartedAt: Timestamp` to
 * `heartedAts: Timestamp[]`.
 *
 * Dry run by default — pass --apply to write. Back up first.
 *
 *   npm run migrate-heartedat:dev01
 *   npm run migrate-heartedat:dev01 -- --apply
 */
import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { applyCommand, loadCredential, requireEnvArg } from './lib.js';

const BATCH_SIZE = 400;

async function main(): Promise<void> {
  const env = requireEnvArg();
  const apply = process.argv.includes('--apply');
  const { credential, projectId } = loadCredential();
  initializeApp({ credential });
  const db = getFirestore();

  console.log(`${apply ? 'APPLYING' : 'DRY RUN'}: hearts.heartedAt -> heartedAts (env ${env}, project ${projectId})`);

  const snap = await db.collection('hearts').get();
  const pending = snap.docs.filter((doc) => doc.get('heartedAt') !== undefined);

  if (apply) {
    for (let i = 0; i < pending.length; i += BATCH_SIZE) {
      const batch = db.batch();
      for (const doc of pending.slice(i, i + BATCH_SIZE)) {
        // arrayUnion keeps timestamps already written by the new API.
        batch.update(doc.ref, {
          heartedAts: FieldValue.arrayUnion(doc.get('heartedAt')),
          heartedAt: FieldValue.delete(),
        });
      }
      await batch.commit();
    }
  }

  console.log(`  scanned: ${snap.size}`);
  console.log(`  ${apply ? 'migrated' : 'to migrate'}: ${pending.length}`);
  if (!apply && pending.length > 0) {
    console.log(`\n  Dry run only. To write these changes:\n    ${applyCommand()}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
