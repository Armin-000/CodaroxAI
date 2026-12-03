import { Router } from "express";
import { exportController, outlineController, outlineStatusController, cancelOutlineController } from "../controllers/presentation.controller.js";

export const presentationRouter = Router();
presentationRouter.post("/outline", outlineController);
presentationRouter.get("/outline/:jobId", outlineStatusController);
presentationRouter.delete("/outline/:jobId", cancelOutlineController);
presentationRouter.post("/export", exportController);
