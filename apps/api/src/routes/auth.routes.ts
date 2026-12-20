import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { requireAuth } from '../middleware/auth.middleware';
import { rateLimitPasswordChange, rateLimitVerifyCheck, rateLimitVerifySend } from '../middleware/rateLimit.middleware';

const router = Router();
const authController = new AuthController();

router.post('/register', rateLimitVerifySend, authController.register.bind(authController));
router.post('/login', authController.login.bind(authController));
router.post('/verify-email', rateLimitVerifyCheck, authController.verifyEmail.bind(authController));
router.post('/resend-verification', rateLimitVerifySend, authController.resendVerification.bind(authController));
router.post('/forgot-password', rateLimitVerifySend, authController.forgotPassword.bind(authController));
router.post('/reset-password', rateLimitVerifyCheck, authController.resetPassword.bind(authController));
router.post('/google', authController.googleLogin.bind(authController));
router.post('/microsoft', authController.microsoftLogin.bind(authController));
router.post('/logout', authController.logout.bind(authController));
router.get('/me', requireAuth, authController.me.bind(authController));
router.patch('/me', requireAuth, authController.updateMe.bind(authController));
router.post('/change-password', requireAuth, rateLimitPasswordChange, authController.changePassword.bind(authController));

export default router;
