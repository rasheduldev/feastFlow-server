import { ObjectId, type Collection } from "mongodb";
import { db } from "../../config/db.ts";

export type PaymentProvider = "sslcommerz" | "stripe";

export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";

export interface Payment {
  _id?: ObjectId;
  bookingId: ObjectId | string;
  bookingNumber?: string;
  customerId: ObjectId | string;
  managerId: ObjectId | string;
  provider: PaymentProvider;
  transactionId: string;
  /** Stripe Checkout Session ID (legacy seed records used sessionId). */
  sessionId: string;
  stripeSessionId?: string;
  amount: number;
  amountCents?: number;
  currency: string;
  status: PaymentStatus;
  paymentMethod?: string;
  gatewayResponse?: Record<string, unknown>;
  verifiedAt?: Date | string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export type SerializedPayment = {
  id: string;
  bookingId: string;
  bookingNumber?: string;
  customerId: string;
  managerId: string;
  provider: PaymentProvider;
  transactionId: string;
  sessionId: string;
  stripeSessionId?: string;
  amount: number;
  amountCents?: number;
  currency: string;
  status: PaymentStatus;
  paymentMethod?: string;
  gatewayResponse?: Record<string, unknown>;
  customerName?: string;
  customerEmail?: string;
  managerName?: string;
  packageName?: string;
  verifiedAt: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export const paymentCollection: Collection<Payment> = db.collection<Payment>("payments");

export function serializeId(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "toString" in value) {
    return (value as { toString(): string }).toString();
  }
  return String(value ?? "");
}

export async function ensurePaymentIndexes() {
  await Promise.all([
    paymentCollection.createIndex({ transactionId: 1 }, { unique: true }),
    // Only one successful payment is ever allowed per booking.
    paymentCollection.createIndex(
      { bookingId: 1 },
      { unique: true, partialFilterExpression: { status: "paid" }, name: "bookingId_1" },
    ),
    paymentCollection.createIndex({ bookingId: 1 }, { name: "bookingId_all" }),
    paymentCollection.createIndex({ customerId: 1, createdAt: -1 }),
    paymentCollection.createIndex({ managerId: 1, createdAt: -1 }),
    paymentCollection.createIndex({ status: 1, createdAt: -1 }),
    paymentCollection.createIndex({ stripeSessionId: 1 }, { sparse: true }),
  ]);
}
