import { Router } from "express";
import { packageRouter } from "../modules/package/package.routes.ts";

export const router = Router();

router.use('/packages', packageRouter)