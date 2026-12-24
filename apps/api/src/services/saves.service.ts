import { db } from '../config/firebase';
import { Timestamp } from 'firebase-admin/firestore';
import { Pantry } from '@pantry-finder/shared';
import { SaveDocument } from '../models/save.schema';
import { PantryService } from './pantry.service';
import { MAX_SAVED_PANTRIES } from '../config/constants';

export type SaveResult = 'saved' | 'not_found' | 'limit_reached';

export class SavesService {
  private savesCol = db.collection('saves');
  private pantriesCol = db.collection('pantries');
  private pantryService = new PantryService();

  private saveRef(userId: string, pantryId: string) {
    return this.savesCol.doc(`${userId}_${pantryId}`);
  }

  async save(userId: string, pantryId: string): Promise<SaveResult> {
    const [saveSnap, pantrySnap] = await Promise.all([
      this.saveRef(userId, pantryId).get(),
      this.pantriesCol.doc(pantryId).get(),
    ]);
    if (saveSnap.exists) return 'saved';
    if (!pantrySnap.exists) return 'not_found';

    const count = (await this.savesCol.where('userId', '==', userId).count().get()).data().count;
    if (count >= MAX_SAVED_PANTRIES) return 'limit_reached';

    const doc: SaveDocument = { userId, pantryId, savedAt: Timestamp.now() };
    await this.saveRef(userId, pantryId).set(doc);
    return 'saved';
  }

  async unsave(userId: string, pantryId: string): Promise<void> {
    await this.saveRef(userId, pantryId).delete();
  }

  async getSavedPantryIds(userId: string): Promise<string[]> {
    const snap = await this.savesCol.where('userId', '==', userId).get();
    return snap.docs
      .map((doc) => doc.data() as SaveDocument)
      .sort((a, b) => b.savedAt.toMillis() - a.savedAt.toMillis())
      .map((save) => save.pantryId);
  }

  async getSavedPantries(userId: string): Promise<Pantry[]> {
    const ids = await this.getSavedPantryIds(userId);
    return this.pantryService.getPantriesByIds(ids);
  }
}
