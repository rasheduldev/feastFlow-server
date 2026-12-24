import { ObjectId } from "mongodb";
import { db } from "../../config/db.js";
export const BOOKING_STATUSES = [
    "pending",
    "confirmed",
    "preparation",
    "in_progress",
    "completed",
    "rejected",
    "cancelled",
];
export const BOOKING_PAYMENT_STATUSES = [
    "unpaid",
    "pending",
    "paid",
    "failed",
    "refunded",
];
export const bookingCollection = db.collection("bookings");
export function serializeId(value) {
    if (typeof value === "string")
        return value;
    if (value && typeof value === "object" && "toString" in value) {
        return value.toString();
    }
    return String(value ?? "");
}
export function byIdFilter(id) {
    const objectId = ObjectId.isValid(id) ? new ObjectId(id) : null;
    return objectId ? { $or: [{ _id: objectId }, { _id: id }] } : { _id: id };
}
export async function ensureBookingIndexes() {
    await Promise.all([
        bookingCollection.createIndex({ customerId: 1, createdAt: -1 }),
        bookingCollection.createIndex({ managerId: 1, createdAt: -1 }),
        bookingCollection.createIndex({ packageId: 1 }),
        bookingCollection.createIndex({ status: 1 }),
        bookingCollection.createIndex({ paymentStatus: 1 }),
        bookingCollection.createIndex({ eventDate: 1 }),
        bookingCollection.createIndex({ bookingNumber: 1 }, { unique: true }),
    ]);
}
