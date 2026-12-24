import { Router } from 'express';
import { SavesController } from '../controllers/saves.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();
const savesController = new SavesController();

router.get('/', requireAuth, savesController.getSaves.bind(savesController));
router.get('/pantries', requireAuth, savesController.getSavedPantries.bind(savesController));
router.post('/:pantryId', requireAuth, savesController.save.bind(savesController));
router.delete('/:pantryId', requireAuth, savesController.unsave.bind(savesController));

export default router;
