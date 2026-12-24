import { Router } from "express";
import { authorize } from "../../middlewares/authorize.js";
import { authenticate } from "../../middlewares/auth.js";
import analyticsController from "./analytics.controller.js";
export const analyticsRouter = Router();
analyticsRouter.get("/admin", authenticate, authorize("admin"), analyticsController.getAdminAnalytics);
analyticsRouter.get("/manager", authenticate, authorize("manager"), analyticsController.getManagerAnalytics);
analyticsRouter.get("/customer", authenticate, authorize("customer"), analyticsController.getCustomerAnalytics);
