import { Router } from 'express';
import { AdminController } from '../controllers/admin.controller';
import { requireAdmin } from '../middleware/auth.middleware';

// Everything under /admin is for apps/admin and requires an admin account.
const router = Router();
const adminController = new AdminController();

router.use(requireAdmin);

router.get('/me', adminController.me.bind(adminController));
router.get('/submissions', adminController.listSubmissions.bind(adminController));
router.get('/submissions/:id', adminController.getSubmission.bind(adminController));
router.post('/submissions/:id/approve', adminController.approveSubmission.bind(adminController));
router.post('/submissions/:id/reject', adminController.rejectSubmission.bind(adminController));
router.post('/submissions/:id/send-published-email', adminController.sendPublishedEmail.bind(adminController));
router.get('/review-items', adminController.listReviewItems.bind(adminController));
router.get('/review-items/:id', adminController.getReviewItem.bind(adminController));
router.delete('/review-items/:id', adminController.deleteReviewItem.bind(adminController));
router.post('/review-items/:id/reject', adminController.rejectReviewItem.bind(adminController));
router.get('/review-items/:id/mapping', adminController.getMappingReview.bind(adminController));
router.post('/review-items/:id/confirm-mapping', adminController.confirmMapping.bind(adminController));
router.get('/review-items/:id/suspicious', adminController.getSuspiciousReview.bind(adminController));
router.post('/review-items/:id/approve-value', adminController.approveValue.bind(adminController));
router.get('/crawl-runs', adminController.listCrawlRuns.bind(adminController));
router.post('/crawl-runs', adminController.startCrawlRun.bind(adminController));
router.get('/crawl-runs/:id', adminController.getCrawlRun.bind(adminController));
router.get('/crawl-runs/:id/log', adminController.getCrawlRunLog.bind(adminController));
router.post('/crawl-runs/:id/abort', adminController.abortCrawlRun.bind(adminController));
router.post('/crawl-runs/:id/revert', adminController.revertRun.bind(adminController));
router.get('/changes', adminController.listChanges.bind(adminController));
router.post('/changes/:id/revert', adminController.revertChange.bind(adminController));
router.get('/pantries/:id', adminController.getPantry.bind(adminController));
router.patch('/pantries/:id', adminController.updatePantry.bind(adminController));
router.post('/pantries/:id/evict-cache', adminController.evictPantryCache.bind(adminController));
router.get('/redis', adminController.getRedisStatus.bind(adminController));
router.get('/redis/keys', adminController.getRedisKeyStats.bind(adminController));
router.get('/redis/entry', adminController.getRedisEntry.bind(adminController));
router.delete('/redis/entry', adminController.deleteRedisEntry.bind(adminController));
router.get('/contact-messages', adminController.listContactMessages.bind(adminController));
router.patch('/contact-messages/:id', adminController.updateContactMessage.bind(adminController));
router.delete('/contact-messages/:id', adminController.deleteContactMessage.bind(adminController));
router.get('/app-config',adminController.getAppConfig.bind(adminController));
router.put('/app-config', adminController.updateAppConfig.bind(adminController));
router.get('/llm-evals',adminController.listLlmEvals.bind(adminController));
router.get('/llm-evals/:id', adminController.getLlmEval.bind(adminController));
router.post('/llm-evals/:id/items/:itemId/grade', adminController.gradeLlmEval.bind(adminController));
router.get('/llm-compares', adminController.listLlmCompares.bind(adminController));
router.post('/llm-compares', adminController.startLlmCompare.bind(adminController));
router.get('/llm-compares/:id', adminController.getLlmCompare.bind(adminController));

export default router;
