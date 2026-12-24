import { ObjectId, type Collection } from "mongodb";

import { db } from "../../config/db.ts";
import type { MenuItem } from "../package/package.model.ts";

export const BOOKING_STATUSES = [
  "pending",
  "confirmed",
  "preparation",
  "in_progress",
  "completed",
  "rejected",
  "cancelled",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const BOOKING_PAYMENT_STATUSES = [
  "unpaid",
  "pending",
  "paid",
  "failed",
  "refunded",
] as const;

export type BookingPaymentStatus = (typeof BOOKING_PAYMENT_STATUSES)[number];

export type BookingSnapshot = {
  name: string;
  image: string;
  categoryName: string;
  pricePerPerson: number;
  minimumGuestCount: number;
  menuItems: MenuItem[];
};

export type BookingStatusEntry = {
  status: BookingStatus;
  changedBy: string;
  changedAt: Date;
  note?: string;
};

export interface Booking {
  _id?: ObjectId;
  bookingNumber: string;
  customerId: string;
  managerId: string;
  packageId: string;
  packageSnapshot: BookingSnapshot;
  eventType: string;
  eventDate: Date;
  eventLocation: string;
  guestCount: number;
  specialInstructions: string;
  totalAmount: number;
  currency: "usd";
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
  statusHistory: BookingStatusEntry[];
  rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type BookingPerson = {
  id: string;
  name: string;
  email?: string;
  image: string | null;
  phone?: string | null;
};

export type BookingPackageInfo = {
  id: string;
  name: string;
  image: string;
  categoryName: string;
  pricePerPerson: number;
  minimumGuestCount: number;
  isActive: boolean;
};

export type SerializedBooking = {
  id: string;
  bookingNumber: string;
  customerId: string;
  managerId: string;
  packageId: string;
  packageSnapshot: BookingSnapshot;
  eventType: string;
  eventDate: string;
  eventLocation: string;
  guestCount: number;
  specialInstructions: string;
  totalAmount: number;
  currency: "usd";
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
  awaitingPayment: boolean;
  statusHistory: Array<{
    status: BookingStatus;
    changedBy: string;
    changedAt: string;
    note?: string;
  }>;
  rejectionReason?: string;
  customer: BookingPerson | null;
  manager: BookingPerson | null;
  package: BookingPackageInfo | null;
  createdAt: string;
  updatedAt: string;
};

export const bookingCollection: Collection<Booking> = db.collection<Booking>("bookings");

export function serializeId(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "toString" in value) {
    return (value as { toString(): string }).toString();
  }
  return String(value ?? "");
}

export function byIdFilter(id: string): Record<string, unknown> {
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
