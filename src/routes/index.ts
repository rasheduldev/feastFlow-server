import { Router } from "express";
import { packageRouter } from "../modules/package/package.routes.ts";
import { paymentRouter } from "../modules/payment/payment.routes.ts";

 const router = Router();

router.use('/packages', packageRouter)
router.use('/payments', paymentRouter)

export default router