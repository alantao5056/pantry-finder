import { Router } from 'express';
import { HeartsController } from '../controllers/hearts.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();
const heartsController = new HeartsController();

router.post('/:pantryId', requireAuth, heartsController.sendHeart.bind(heartsController));

export default router;
