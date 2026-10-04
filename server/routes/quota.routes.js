import { Router } from "express";
import { quotaController } from "../controllers/quota.controller.js";

export const quotaRouter = Router();
quotaRouter.get("/", quotaController);
