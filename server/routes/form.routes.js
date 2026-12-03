import { Router } from 'express';
import { generateFormController, formStatusController, cancelFormController } from '../controllers/form.controller.js';
export const formRouter = Router();
formRouter.post('/generate', generateFormController);
formRouter.get('/generate/:jobId', formStatusController);
formRouter.delete('/generate/:jobId', cancelFormController);
