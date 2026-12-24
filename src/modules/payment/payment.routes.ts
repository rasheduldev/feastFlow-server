import { Router } from "express";

import { authorize } from "../../middlewares/authorize.ts";
import { authenticate } from "../../middlewares/auth.ts";
import paymentController from "./payment.controller.ts";

export const paymentRouter = Router();

paymentRouter.get("/", authenticate, authorize("customer", "manager", "admin"), paymentController.getAllPayments);
paymentRouter.post("/checkout", authenticate, authorize("customer"), paymentController.createCheckout);
paymentRouter.get("/verify", authenticate, authorize("customer", "manager", "admin"), paymentController.verifyPayment);
paymentRouter.post("/cancel", authenticate, authorize("customer"), paymentController.cancelCheckout);
paymentRouter.get("/:id", authenticate, authorize("customer", "manager", "admin"), paymentController.getPayment);

// Webhook-ready: when STRIPE_WEBHOOK_SECRET is configured, mount a raw-body
// handler for POST /api/v1/payments/webhook in app.ts BEFORE express.json(),
// verify with constructWebhookEvent(), and pass the event to processStripeWebhookEvent().
