import { Router } from "express";

import { authorize } from "../../middlewares/authorize.ts";
import { authenticate } from "../../middlewares/auth.ts";
import analyticsController from "./analytics.controller.ts";

export const analyticsRouter = Router();

analyticsRouter.get("/admin", authenticate, authorize("admin"), analyticsController.getAdminAnalytics);
analyticsRouter.get("/manager", authenticate, authorize("manager"), analyticsController.getManagerAnalytics);
analyticsRouter.get("/customer", authenticate, authorize("customer"), analyticsController.getCustomerAnalytics);
