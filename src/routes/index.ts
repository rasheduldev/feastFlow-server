import { Router } from "express";

import { aiRouter } from "../modules/ai/ai.routes.ts";
import { analyticsRouter } from "../modules/analytics/analytics.routes.ts";
import { bookingRouter } from "../modules/booking/booking.routes.ts";
import { categoryRouter } from "../modules/category/category.routes.ts";
import { packageRouter } from "../modules/package/package.routes.ts";
import { paymentRouter } from "../modules/payment/payment.routes.ts";
import { userRouter } from "../modules/user/user.routes.ts";

const router = Router();

router.use("/ai", aiRouter);
router.use("/categories", categoryRouter);
router.use("/packages", packageRouter);
router.use("/bookings", bookingRouter);
router.use("/payments", paymentRouter);
router.use("/analytics", analyticsRouter);
router.use("/users", userRouter);

export default router;
