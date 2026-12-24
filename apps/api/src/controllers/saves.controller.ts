import { Response } from 'express';
import { AuthedRequest } from '../middleware/auth.middleware';
import { SavesService } from '../services/saves.service';
import { MAX_SAVED_PANTRIES } from '../config/constants';

const savesService = new SavesService();

export class SavesController {
  async getSaves(req: AuthedRequest, res: Response): Promise<void> {
    try {
      const pantryIds = await savesService.getSavedPantryIds(req.user!.sub);
      res.status(200).json({ pantryIds });
    } catch (error) {
      console.error('Error fetching saves:', error);
      res.status(500).json({ error: 'Internal server error.' });
    }
  }

  async getSavedPantries(req: AuthedRequest, res: Response): Promise<void> {
    try {
      const pantries = await savesService.getSavedPantries(req.user!.sub);
      res.status(200).json({ pantries });
    } catch (error) {
      console.error('Error fetching saved pantries:', error);
      res.status(500).json({ error: 'Internal server error.' });
    }
  }

  async save(req: AuthedRequest, res: Response): Promise<void> {
    try {
      const result = await savesService.save(req.user!.sub, req.params.pantryId as string);
      if (result === 'not_found') {
        res.status(404).json({ error: 'Pantry not found.' });
        return;
      }
      if (result === 'limit_reached') {
        res.status(409).json({ error: `You can save up to ${MAX_SAVED_PANTRIES} pantries.` });
        return;
      }
      res.status(200).json({ success: true });
    } catch (error) {
      console.error('Error saving pantry:', error);
      res.status(500).json({ error: 'Internal server error.' });
    }
  }

  async unsave(req: AuthedRequest, res: Response): Promise<void> {
    try {
      await savesService.unsave(req.user!.sub, req.params.pantryId as string);
      res.status(200).json({ success: true });
    } catch (error) {
      console.error('Error unsaving pantry:', error);
      res.status(500).json({ error: 'Internal server error.' });
    }
  }
}
