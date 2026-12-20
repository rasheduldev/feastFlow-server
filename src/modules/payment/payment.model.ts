import { ObjectId, type Collection } from "mongodb";
import { db } from "../../config/db.ts";

export type PaymentProvider = "sslcommerz" | "stripe";

export type PaymentStatus =
  | "pending"
  | "paid"
  | "failed"
  | "refunded";

export interface Payment {
  _id?: ObjectId;
  bookingId: ObjectId;
  customerId: ObjectId;
  managerId: ObjectId;
  provider: PaymentProvider;
  transactionId: string;
  sessionId: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  paymentMethod?: string;
  gatewayResponse?: Record<string, unknown>;
  verifiedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export const paymentCollection: Collection<Payment> =
  db.collection<Payment>("payments");