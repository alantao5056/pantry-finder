// One-off: deletes `user_submission` entries from `review_items`; see README.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { applyCommand, loadCredential, requireEnvArg } from './lib.js';

const BATCH_SIZE = 500;

async function main(): Promise<void> {
  const env = requireEnvArg();
  const apply = process.argv.includes('--apply');
  const { credential, projectId } = loadCredential();
  initializeApp({ credential });
  const db = getFirestore();

  console.log(`${apply ? 'APPLYING' : 'DRY RUN'}: review_items cleanup (env ${env}, project ${projectId})`);

  const items = await db.collection('review_items').where('type', '==', 'user_submission').get();
  const submissions = await db.collection('pantry_submissions').get();
  const statusById = new Map(submissions.docs.map((d) => [d.id, d.get('status') as unknown]));

  for (const d of submissions.docs) {
    if (!d.get('status')) console.error(`  submission ${d.id} has no status and won't be listed in the admin.`);
  }

  const toDelete = items.docs.filter((d) => {
    const submissionStatus = statusById.get(d.get('submissionId'));
    const ok = submissionStatus !== undefined && submissionStatus === d.get('status');
    if (!ok) {
      console.error(`  kept ${d.id}: item is ${d.get('status')}, submission is ${submissionStatus ?? 'missing'}.`);
      process.exitCode = 1;
    }
    return ok;
  });
  for (const d of toDelete) console.log(`  ${d.id}: ${d.get('title')} (${d.get('status')})`);

  if (apply) {
    for (let i = 0; i < toDelete.length; i += BATCH_SIZE) {
      const batch = db.batch();
      for (const d of toDelete.slice(i, i + BATCH_SIZE)) batch.delete(d.ref);
      await batch.commit();
    }
  }

  console.log(`  ${apply ? 'deleted' : 'to delete'}: ${toDelete.length}, kept: ${items.size - toDelete.length}`);
  if (!apply && toDelete.length > 0) {
    console.log(`\n  Dry run only. To delete:\n    ${applyCommand()}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
