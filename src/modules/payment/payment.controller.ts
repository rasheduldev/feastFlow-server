import type { Request, Response } from "express";

import paymentService from "./payment.service.ts";

const getAllPayments = async (req: Request, res: Response) => {
  const user = req.authUser!;
  const payments = await paymentService.loadAllPayments();

  let scoped = payments;
  if (user.role === "customer") {
    scoped = payments.filter((p) => String(p.customerId) === user.id);
  } else if (user.role === "manager") {
    scoped = payments.filter((p) => String(p.managerId) === user.id);
  }

  res.json({ success: true, data: scoped });
};

export default { getAllPayments };
