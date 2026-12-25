import { Router } from "express";

import aiController from "./ai.controller.ts";

export const aiRouter = Router();

aiRouter.post("/chat", aiController.chat);
