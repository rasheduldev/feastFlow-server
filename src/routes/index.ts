import { Router } from "express";

import { packageRouter } from "../modules/package/package.routes.ts";
import { paymentRouter } from "../modules/payment/payment.routes.ts";
import { userRouter } from "../modules/user/user.routes.ts";

const router = Router();

router.use("/packages", packageRouter);
router.use("/payments", paymentRouter);
router.use("/users", userRouter);

export default router;
