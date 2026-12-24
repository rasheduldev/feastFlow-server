import { randomBytes } from "node:crypto";

import { ObjectId, type Document } from "mongodb";

import type { AuthUser } from "../../middlewares/auth.ts";
import {
  packageCollection,
  serializeId as serializePackageId,
  type PackageDoc,
} from "../package/package.model.ts";
import { userCollection } from "../user/user.model.ts";
import {
  BOOKING_PAYMENT_STATUSES,
  BOOKING_STATUSES,
  bookingCollection,
  byIdFilter,
  serializeId,
  type Booking,
  type BookingStatusEntry,
  type BookingPackageInfo,
  type BookingPaymentStatus,
  type BookingPerson,
  type BookingSnapshot,
  type BookingStatus,
  type SerializedBooking,
} from "./booking.model.ts";

export type ValidationError = { field: string; message: string };

export type BookingListQuery = {
  view?: unknown;
  search?: unknown;
  customerName?: unknown;
  managerId?: unknown;
  status?: unknown;
  paymentStatus?: unknown;
  eventDate?: unknown;
  dateFrom?: unknown;
  dateTo?: unknown;
  page?: unknown;
  limit?: unknown;
};

export type BookingListResult = {
  items: SerializedBooking[];
  meta: { total: number; page: number; limit: number; totalPages: number };
};

type BookingInput = {
  packageId: unknown;
  eventDate: unknown;
  eventLocation: unknown;
  guestCount: unknown;
  eventType?: unknown;
  specialInstructions?: unknown;
};

const USER_PROJECTION = {
  _id: 1,
  id: 1,
  name: 1,
  email: 1,
  image: 1,
  phone: 1,
};

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePage(value: unknown, fallback: number, max: number): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(max, Math.floor(n));
}

function toIsoDate(value: Date | string | undefined | null): string {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function toPerson(doc: Record<string, unknown> | undefined | null): BookingPerson | null {
  if (!doc) return null;
  return {
    id: serializeId(doc.id || doc._id),
    name: typeof doc.name === "string" ? doc.name : "",
    email: typeof doc.email === "string" ? doc.email : undefined,
    image: typeof doc.image === "string" ? doc.image : null,
    phone: typeof doc.phone === "string" ? doc.phone : undefined,
  };
}

function toPackageInfo(doc: Record<string, unknown> | undefined | null): BookingPackageInfo | null {
  if (!doc) return null;
  return {
    id: serializeId(doc.id || doc._id),
    name: typeof doc.name === "string" ? doc.name : "",
    image: typeof doc.image === "string" ? doc.image : "",
    categoryName: typeof doc.categoryName === "string" ? doc.categoryName : "",
    pricePerPerson: Number(doc.pricePerPerson) || 0,
    minimumGuestCount: Number(doc.minimumGuestCount) || 0,
    isActive: doc.isActive !== false,
  };
}

function serializeBooking(doc: Booking & Record<string, unknown>): SerializedBooking {
  const snapshot: BookingSnapshot = {
    name: doc.packageSnapshot?.name || "",
    image: doc.packageSnapshot?.image || "",
    categoryName: doc.packageSnapshot?.categoryName || "",
    pricePerPerson: Number(doc.packageSnapshot?.pricePerPerson) || 0,
    minimumGuestCount: Number(doc.packageSnapshot?.minimumGuestCount) || 0,
    menuItems: Array.isArray(doc.packageSnapshot?.menuItems) ? doc.packageSnapshot.menuItems : [],
  };
  const paymentStatus: BookingPaymentStatus =
    doc.paymentStatus && BOOKING_PAYMENT_STATUSES.includes(doc.paymentStatus)
      ? doc.paymentStatus
      : "unpaid";

  return {
    id: serializeId(doc._id),
    bookingNumber: doc.bookingNumber || "",
    customerId: doc.customerId,
    managerId: doc.managerId,
    packageId: doc.packageId,
    packageSnapshot: snapshot,
    eventType: doc.eventType || snapshot.categoryName,
    eventDate: toIsoDate(doc.eventDate),
    eventLocation: doc.eventLocation || "",
    guestCount: Number(doc.guestCount) || 0,
    specialInstructions: doc.specialInstructions || "",
    totalAmount: Number(doc.totalAmount) || 0,
    currency: "usd",
    status: doc.status,
    paymentStatus,
    awaitingPayment:
      doc.status === "completed" && paymentStatus !== "paid" && paymentStatus !== "refunded",
    statusHistory: Array.isArray(doc.statusHistory)
      ? doc.statusHistory.map((entry) => ({
          status: entry.status,
          changedBy: entry.changedBy,
          changedAt: toIsoDate(entry.changedAt),
          ...(entry.note ? { note: entry.note } : {}),
        }))
      : [],
    ...(doc.rejectionReason ? { rejectionReason: doc.rejectionReason } : {}),
    customer: toPerson(doc._customer as Record<string, unknown> | undefined),
    manager: toPerson(doc._manager as Record<string, unknown> | undefined),
    package: toPackageInfo(doc._package as Record<string, unknown> | undefined),
    createdAt: toIsoDate(doc.createdAt),
    updatedAt: toIsoDate(doc.updatedAt),
  };
}

function enrichmentStages(): Document[] {
  return [
    {
      $lookup: {
        from: "user",
        let: { refId: "$customerId" },
        pipeline: [
          { $match: { $expr: { $eq: [{ $toString: "$_id" }, "$$refId"] } } },
          { $project: USER_PROJECTION },
          { $limit: 1 },
        ],
        as: "_customer",
      },
    },
    {
      $lookup: {
        from: "user",
        let: { refId: "$managerId" },
        pipeline: [
          { $match: { $expr: { $eq: [{ $toString: "$_id" }, "$$refId"] } } },
          { $project: USER_PROJECTION },
          { $limit: 1 },
        ],
        as: "_manager",
      },
    },
    {
      $lookup: {
        from: "packages",
        let: { refId: "$packageId" },
        pipeline: [
          { $match: { $expr: { $eq: [{ $toString: "$_id" }, "$$refId"] } } },
          { $project: { _id: 1, id: 1, name: 1, image: 1, categoryName: 1, pricePerPerson: 1, minimumGuestCount: 1, isActive: 1 } },
          { $limit: 1 },
        ],
        as: "_package",
      },
    },
    {
      $addFields: {
        _customer: { $arrayElemAt: ["$_customer", 0] },
        _manager: { $arrayElemAt: ["$_manager", 0] },
        _package: { $arrayElemAt: ["$_package", 0] },
      },
    },
  ];
}

async function runBookingPipeline(match: Record<string, unknown>): Promise<SerializedBooking[]> {
  const docs = await bookingCollection
    .aggregate<Booking & Record<string, unknown>>([{ $match: match }, ...enrichmentStages()])
    .toArray();
  return docs.map(serializeBooking);
}

function buildFilters(base: Record<string, unknown>, query: BookingListQuery): Record<string, unknown> {
  const filter: Record<string, unknown> = { ...base };

  const view = trimmed(query.view);
  if (view === "requests") {
    filter.status = { $in: ["pending", "rejected", "cancelled"] };
  } else if (view === "events") {
    filter.status = { $in: ["confirmed", "preparation", "in_progress", "completed"] };
  }

  const status = trimmed(query.status);
  if (status && BOOKING_STATUSES.includes(status as BookingStatus)) {
    filter.status = status;
  } else if (status === "awaiting_payment") {
    filter.status = "completed";
    filter.paymentStatus = { $nin: ["paid", "refunded"] };
  }

  const paymentStatus = trimmed(query.paymentStatus);
  if (paymentStatus === "awaiting_payment") {
    filter.status = "completed";
    filter.paymentStatus = { $nin: ["paid", "refunded"] };
  } else if (paymentStatus && BOOKING_PAYMENT_STATUSES.includes(paymentStatus as BookingPaymentStatus)) {
    filter.paymentStatus = paymentStatus;
  }

  const managerId = trimmed(query.managerId);
  if (managerId) filter.managerId = managerId;

  const eventDate = trimmed(query.eventDate);
  if (/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
    const start = new Date(`${eventDate}T00:00:00.000Z`);
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    filter.eventDate = { $gte: start, $lt: end };
  }

  const dateFrom = trimmed(query.dateFrom);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
    const start = new Date(`${dateFrom}T00:00:00.000Z`);
    filter.eventDate = {
      ...((filter.eventDate as Record<string, unknown>) || {}),
      $gte: start,
    };
  }

  const dateTo = trimmed(query.dateTo);
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
    const end = new Date(`${dateTo}T00:00:00.000Z`);
    filter.eventDate = {
      ...((filter.eventDate as Record<string, unknown>) || {}),
      $lt: new Date(end.getTime() + 24 * 60 * 60 * 1000),
    };
  }

  return filter;
}

async function listBookings(
  base: Record<string, unknown>,
  query: BookingListQuery,
): Promise<BookingListResult> {
  const page = parsePage(query.page, 1, 10000);
  const limit = parsePage(query.limit, 20, 50);
  const skip = (page - 1) * limit;
  const filter = buildFilters(base, query);

  const search = trimmed(query.search) || trimmed(query.customerName);
  const regex = search ? { $regex: escapeRegex(search), $options: "i" } : null;

  const pipeline: Document[] = [
    { $match: filter },
    ...enrichmentStages(),
  ];

  if (regex) {
    const fields = [
      "$bookingNumber",
      "$packageSnapshot.name",
      "$eventLocation",
      "$eventType",
      "$customer.name",
      "$customer.email",
      "$manager.name",
    ];
    pipeline.push({
      $match: trimmed(query.customerName) && !trimmed(query.search)
        ? { "customer.name": regex }
        : { $or: fields.map((field) => ({ [field]: regex })) },
    });
  }

  const [result] = await bookingCollection
    .aggregate<{ items: Array<Booking & Record<string, unknown>>; total: Array<{ count: number }> }>([
      ...pipeline,
      {
        $facet: {
          items: [{ $sort: { createdAt: -1 } }, { $skip: skip }, { $limit: limit }],
          total: [{ $count: "count" }],
        },
      },
    ])
    .toArray();

  const items = (result?.items || []).map(serializeBooking);
  const total = result?.total?.[0]?.count || 0;

  return {
    items,
    meta: { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

const createBooking = async (
  customerId: string,
  input: BookingInput,
): Promise<{ booking?: SerializedBooking; errors?: ValidationError[]; message?: string }> => {
  const errors: ValidationError[] = [];
  const packageId = trimmed(input.packageId);
  const eventLocation = trimmed(input.eventLocation);
  const specialInstructions = trimmed(input.specialInstructions);
  const eventType = trimmed(input.eventType);
  const guestCount = Number(input.guestCount);
  const eventDateRaw = input.eventDate;

  if (!packageId) errors.push({ field: "packageId", message: "Please select a catering package." });
  if (eventLocation.length < 3) {
    errors.push({ field: "eventLocation", message: "Event location is required (at least 3 characters)." });
  } else if (eventLocation.length > 300) {
    errors.push({ field: "eventLocation", message: "Event location must be 300 characters or less." });
  }

  if (!Number.isInteger(guestCount) || guestCount < 1) {
    errors.push({ field: "guestCount", message: "Guest count must be a whole number of at least 1." });
  } else if (guestCount > 100000) {
    errors.push({ field: "guestCount", message: "Guest count is too large." });
  }

  if (specialInstructions.length > 2000) {
    errors.push({ field: "specialInstructions", message: "Special instructions must be 2000 characters or less." });
  }
  if (eventType.length > 80) {
    errors.push({ field: "eventType", message: "Event type must be 80 characters or less." });
  }

  const parsedDate =
    typeof eventDateRaw === "string" || typeof eventDateRaw === "number"
      ? new Date(eventDateRaw)
      : null;
  const todayStart = new Date();
  todayStart.setUTCHours(0, 0, 0, 0);
  const maxDate = new Date(todayStart.getTime() + 5 * 365 * 24 * 60 * 60 * 1000);

  if (!parsedDate || Number.isNaN(parsedDate.getTime())) {
    errors.push({ field: "eventDate", message: "Please provide a valid event date." });
  } else if (parsedDate < todayStart) {
    errors.push({ field: "eventDate", message: "Event date cannot be in the past." });
  } else if (parsedDate > maxDate) {
    errors.push({ field: "eventDate", message: "Event date is too far in the future." });
  }

  if (errors.length > 0) return { errors };

  // Always read the fixed price from the database; client-supplied price/total is never accepted.
  const pkg = await packageCollection.findOne({
    ...byIdFilter(packageId),
    isDeleted: { $ne: true },
    isActive: { $ne: false },
  }) as PackageDoc | null;

  if (!pkg) {
    return { errors: [{ field: "packageId", message: "This catering package is not available." }] };
  }

  const managerId = serializePackageId(pkg.managerId);
  const managerObjectId = ObjectId.isValid(managerId) ? new ObjectId(managerId) : null;
  const manager = await userCollection.findOne(
    managerObjectId
      ? { $or: [{ _id: managerObjectId }, { id: managerId }], role: "manager" }
      : { id: managerId, role: "manager" },
    { projection: { _id: 1, status: 1 } },
  );

  if (!manager || manager.status === "inactive") {
    return { message: "This package's catering partner is currently unavailable for new bookings." };
  }

  if (guestCount < Number(pkg.minimumGuestCount)) {
    return {
      errors: [
        {
          field: "guestCount",
          message: `This package requires at least ${pkg.minimumGuestCount} guests.`,
        },
      ],
    };
  }

  const totalAmount = Math.round(Number(pkg.pricePerPerson) * guestCount * 100) / 100;
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    return { message: "Unable to calculate the booking amount. Please contact support." };
  }

  const now = new Date();
  const snapshot: BookingSnapshot = {
    name: pkg.name,
    image: pkg.image || "",
    categoryName: pkg.categoryName || "",
    pricePerPerson: Number(pkg.pricePerPerson),
    minimumGuestCount: Number(pkg.minimumGuestCount),
    menuItems: Array.isArray(pkg.menuItems) ? pkg.menuItems : [],
  };

  const doc: Booking = {
    bookingNumber: `FF-${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}${String(now.getUTCDate()).padStart(2, "0")}-${randomBytes(3).toString("hex").toUpperCase()}`,
    customerId,
    managerId,
    packageId: serializePackageId(pkg._id),
    packageSnapshot: snapshot,
    eventType: eventType || pkg.categoryName || "Catering Event",
    eventDate: parsedDate!,
    eventLocation,
    guestCount,
    specialInstructions,
    totalAmount,
    currency: "usd",
    status: "pending",
    paymentStatus: "unpaid",
    statusHistory: [{ status: "pending", changedBy: customerId, changedAt: now }],
    createdAt: now,
    updatedAt: now,
  };

  const inserted = await bookingCollection.insertOne(doc);
  const items = await runBookingPipeline({ _id: inserted.insertedId });
  return { booking: items[0] };
};

const getBookingForUser = async (
  id: string,
  user: AuthUser,
): Promise<{ booking?: SerializedBooking; forbidden?: boolean; notFound?: boolean }> => {
  const raw = await bookingCollection.findOne(byIdFilter(id));
  if (!raw) return { notFound: true };

  const isOwner =
    user.role === "admin" ||
    (user.role === "customer" && raw.customerId === user.id) ||
    (user.role === "manager" && raw.managerId === user.id);

  if (!isOwner) return { forbidden: true };

  const items = await runBookingPipeline({ _id: raw._id });
  return { booking: items[0] };
};

const cancelBooking = async (
  id: string,
  customerId: string,
): Promise<{ booking?: SerializedBooking; notFound?: boolean; forbidden?: boolean; invalidState?: boolean }> => {
  const raw = await bookingCollection.findOne(byIdFilter(id));
  if (!raw) return { notFound: true };
  if (raw.customerId !== customerId) return { forbidden: true };
  if (raw.status !== "pending") return { invalidState: true };

  const now = new Date();
  const updated = await bookingCollection.updateOne(
    { _id: raw._id, customerId, status: "pending" },
    {
      $set: { status: "cancelled", updatedAt: now },
      $push: { statusHistory: { status: "cancelled", changedBy: customerId, changedAt: now } },
    },
  );
  if (updated.matchedCount === 0) return { invalidState: true };

  const items = await runBookingPipeline({ _id: raw._id });
  return { booking: items[0] };
};

const respondToBooking = async (
  id: string,
  managerId: string,
  decision: unknown,
  reason: unknown,
): Promise<{
  booking?: SerializedBooking;
  notFound?: boolean;
  forbidden?: boolean;
  invalidState?: boolean;
  errors?: ValidationError[];
}> => {
  const action = trimmed(decision).toLowerCase();
  if (action !== "accept" && action !== "reject") {
    return { errors: [{ field: "decision", message: "Decision must be 'accept' or 'reject'." }] };
  }
  const rejectionReason = trimmed(reason);
  if (action === "reject" && rejectionReason.length > 500) {
    return { errors: [{ field: "reason", message: "Rejection reason must be 500 characters or less." }] };
  }

  const raw = await bookingCollection.findOne(byIdFilter(id));
  if (!raw) return { notFound: true };
  if (raw.managerId !== managerId) return { forbidden: true };
  if (raw.status !== "pending") return { invalidState: true };

  const nextStatus: BookingStatus = action === "accept" ? "confirmed" : "rejected";
  const now = new Date();
  const updated = await bookingCollection.updateOne(
    { _id: raw._id, managerId, status: "pending" },
    {
      $set: {
        status: nextStatus,
        updatedAt: now,
        ...(action === "reject" && rejectionReason ? { rejectionReason } : {}),
      },
      $push: {
        statusHistory: {
          status: nextStatus,
          changedBy: managerId,
          changedAt: now,
          ...(action === "reject" && rejectionReason ? { note: rejectionReason } : {}),
        } as BookingStatusEntry,
      },
    },
  );
  if (updated.matchedCount === 0) return { invalidState: true };

  const items = await runBookingPipeline({ _id: raw._id });
  return { booking: items[0] };
};

const NEXT_PROGRESS: Partial<Record<BookingStatus, BookingStatus>> = {
  confirmed: "preparation",
  preparation: "in_progress",
  in_progress: "completed",
};

const advanceProgress = async (
  id: string,
  managerId: string,
): Promise<{ booking?: SerializedBooking; notFound?: boolean; forbidden?: boolean; invalidState?: boolean }> => {
  const raw = await bookingCollection.findOne(byIdFilter(id));
  if (!raw) return { notFound: true };
  if (raw.managerId !== managerId) return { forbidden: true };

  const nextStatus = NEXT_PROGRESS[raw.status];
  if (!nextStatus) return { invalidState: true };

  const now = new Date();
  const updated = await bookingCollection.updateOne(
    { _id: raw._id, managerId, status: raw.status },
    {
      $set: { status: nextStatus, updatedAt: now },
      $push: { statusHistory: { status: nextStatus, changedBy: managerId, changedAt: now } },
    },
  );
  if (updated.matchedCount === 0) return { invalidState: true };

  const items = await runBookingPipeline({ _id: raw._id });
  return { booking: items[0] };
};

export default {
  createBooking,
  getBookingForUser,
  listBookings,
  cancelBooking,
  respondToBooking,
  advanceProgress,
  listCustomerBookings: (customerId: string, query: BookingListQuery) =>
    listBookings({ customerId }, query),
  listManagerBookings: (managerId: string, query: BookingListQuery) =>
    listBookings({ managerId }, query),
  listAdminBookings: (query: BookingListQuery) => listBookings({}, query),
};
