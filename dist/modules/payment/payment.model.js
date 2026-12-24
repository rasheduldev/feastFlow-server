import { ObjectId } from "mongodb";
import { db } from "../../config/db.js";
export const paymentCollection = db.collection("payments");
export function serializeId(value) {
    if (typeof value === "string")
        return value;
    if (value && typeof value === "object" && "toString" in value) {
        return value.toString();
    }
    return String(value ?? "");
}
export async function ensurePaymentIndexes() {
    await Promise.all([
        paymentCollection.createIndex({ transactionId: 1 }, { unique: true }),
        // Only one successful payment is ever allowed per booking.
        paymentCollection.createIndex({ bookingId: 1 }, { unique: true, partialFilterExpression: { status: "paid" }, name: "bookingId_1" }),
        paymentCollection.createIndex({ bookingId: 1 }, { name: "bookingId_all" }),
        paymentCollection.createIndex({ customerId: 1, createdAt: -1 }),
        paymentCollection.createIndex({ managerId: 1, createdAt: -1 }),
        paymentCollection.createIndex({ status: 1, createdAt: -1 }),
        paymentCollection.createIndex({ stripeSessionId: 1 }, { sparse: true }),
    ]);
}
