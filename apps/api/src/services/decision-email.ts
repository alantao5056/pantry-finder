import { Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { pruneUndefined } from '@pantry-finder/shared';

/** Never throws: a failed email doesn't undo the decision. */
export async function sendDecisionEmail(ref: DocumentReference, send: () => Promise<void>): Promise<boolean> {
  let error: string | undefined;
  try {
    await send();
  } catch (err) {
    error = err instanceof Error ? err.message : String(err);
    console.error(`Decision email for ${ref.path} failed:`, err);
  }
  try {
    await ref.update({
      decisionEmail: pruneUndefined({ status: error === undefined ? 'sent' : 'failed', at: Timestamp.now(), error }),
    });
  } catch (err) {
    console.error(`Recording the decision email for ${ref.path} failed:`, err);
  }
  return error === undefined;
}
