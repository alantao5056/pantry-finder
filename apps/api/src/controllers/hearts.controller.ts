import { Response } from 'express';
import { AuthedRequest } from '../middleware/auth.middleware';
import { HeartsService } from '../services/hearts.service';
import { DAILY_HEART_LIMIT } from '@pantry-finder/shared';

const heartsService = new HeartsService();

export class HeartsController {
  async sendHeart(req: AuthedRequest, res: Response): Promise<void> {
    try {
      const result = await heartsService.sendHeart(req.user!.sub, req.params.pantryId as string);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Pantry not found.' });
        return;
      }
      if (result.status === 'quota_exceeded') {
        res.status(429).json({ error: `You've sent all ${DAILY_HEART_LIMIT} thanks for today.` });
        return;
      }
      res.status(200).json({ heartCount: result.heartCount });
    } catch (error) {
      console.error('Error sending heart:', error);
      res.status(500).json({ error: 'Internal server error.' });
    }
  }
}
