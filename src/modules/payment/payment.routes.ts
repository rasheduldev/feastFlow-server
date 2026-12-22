import { Router } from "express";

import { authorize } from "../../middlewares/authorize.ts";
import { authenticate } from "../../middlewares/auth.ts";
import paymentController from "./payment.controller.ts";

export const paymentRouter = Router();

paymentRouter.get("/", authenticate, authorize("customer", "manager", "admin"), paymentController.getAllPayments);
