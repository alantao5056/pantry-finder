import { Router } from 'express';
import { ClaimsController } from '../controllers/claims.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { rateLimitClaim, rateLimitPantryUpdate } from '../middleware/rateLimit.middleware';

const router = Router();
const claimsController = new ClaimsController();

router.get('/', requireAuth, claimsController.list.bind(claimsController));
router.post('/', requireAuth, rateLimitClaim, claimsController.submit.bind(claimsController));
router.delete('/:id', requireAuth, claimsController.end.bind(claimsController));
router.get('/:id/update', requireAuth, claimsController.getUpdate.bind(claimsController));
router.put('/:id/update', requireAuth, rateLimitPantryUpdate, claimsController.submitUpdate.bind(claimsController));
router.delete('/:id/update', requireAuth, claimsController.withdrawUpdate.bind(claimsController));

export default router;
