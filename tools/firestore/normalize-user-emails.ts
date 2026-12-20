/**
 * One-off migration: rename `users` docs whose ID isn't a trimmed, lowercase
 * email, and move their `hearts`. Conflicts are reported, never merged.
 *
 * Dry run by default — pass --apply to write. Back up first.
 *
 *   npm run normalize-emails:dev01
 *   npm run normalize-emails:dev01 -- --apply
 */
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { applyCommand, loadCredential, requireEnvArg } from './lib.js';

/** Pending codes are HMACs over the old email, so they can't be carried over. */
const CODE_FIELDS = [
  'verificationCodeHash',
  'verificationCodeExpiresAt',
  'verificationCodeSentAt',
  'verificationAttempts',
];

const normalize = (email: string): string => email.trim().toLowerCase();

/** Move one user and their hearts atomically. Returns the number of hearts moved. */
async function renameUser(db: Firestore, from: string, to: string): Promise<number> {
  const users = db.collection('users');
  const hearts = db.collection('hearts');

  return db.runTransaction(async (tx) => {
    const source = await tx.get(users.doc(from));
    const target = await tx.get(users.doc(to));
    const owned = await tx.get(hearts.where('userId', '==', from));
    const data = source.data();
    if (!data) throw new Error('source no longer exists');
    if (target.exists) throw new Error(`${to} already exists`);

    for (const field of CODE_FIELDS) delete data[field];
    tx.create(users.doc(to), { ...data, email: to });
    for (const heart of owned.docs) {
      // set(), not create(): an orphaned heart may already use the new ID.
      tx.set(hearts.doc(`${to}_${heart.get('pantryId')}`), { ...heart.data(), userId: to });
      tx.delete(heart.ref);
    }
    tx.delete(source.ref);
    return owned.size;
  });
}

async function main(): Promise<void> {
  const env = requireEnvArg();
  const apply = process.argv.includes('--apply');
  const { credential, projectId } = loadCredential();
  initializeApp({ credential });
  const db = getFirestore();

  console.log(`${apply ? 'APPLYING' : 'DRY RUN'}: normalize user emails (env ${env}, project ${projectId})`);

  const ids = (await db.collection('users').get()).docs.map((doc) => doc.id);
  const idsByTarget = new Map<string, string[]>();
  for (const id of ids) {
    const target = normalize(id);
    idsByTarget.set(target, [...(idsByTarget.get(target) ?? []), id]);
  }

  let renamed = 0;
  let problems = 0;
  for (const [to, sources] of idsByTarget) {
    if (sources.length > 1) {
      problems += 1;
      console.error(`  CONFLICT, skipped: ${sources.join(', ')}`);
      continue;
    }
    const [from] = sources;
    if (from === to) continue;

    try {
      const hearts = apply
        ? await renameUser(db, from, to)
        : (await db.collection('hearts').where('userId', '==', from).get()).size;
      renamed += 1;
      console.log(`  ${from} -> ${to} (${hearts} hearts)`);
    } catch (err) {
      problems += 1;
      console.error(`  FAILED: ${from}: ${err instanceof Error ? err.message : err}`);
    }
  }

  console.log(`  scanned: ${ids.length}`);
  console.log(`  ${apply ? 'renamed' : 'to rename'}: ${renamed}`);
  if (problems) {
    console.error(`  conflicts/failures: ${problems}`);
    process.exitCode = 1;
  }
  if (!apply && renamed > 0) {
    console.log(`\n  Dry run only. To write these changes:\n    ${applyCommand()}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
