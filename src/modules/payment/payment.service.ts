import { randomBytes } from "node:crypto";

import { ObjectId, type Document, type Filter } from "mongodb";
import type Stripe from "stripe";

import type { AuthUser } from "../../middlewares/auth.ts";
import { bookingCollection, byIdFilter } from "../booking/booking.model.ts";
import {
  paymentCollection,
  serializeId,
  type Payment,
  type SerializedPayment,
} from "./payment.model.ts";
import { getClientUrl, getStripeClient, STRIPE_CURRENCY } from "./stripe.client.ts";

export type PaymentListQuery = {
  status?: unknown;
  provider?: unknown;
  bookingId?: unknown;
  search?: unknown;
  page?: unknown;
  limit?: unknown;
};

export type PaymentListResult = {
  items: SerializedPayment[];
  meta: { total: number; page: number; limit: number; totalPages: number };
};

export type CheckoutResult =
  | { checkoutUrl: string; payment: SerializedPayment; reused?: boolean }
  | { error: string; statusCode: number };

export type VerificationResult =
  | { payment: SerializedPayment; bookingId: string; settled: boolean; alreadySettled?: boolean; unpaid?: boolean; expired?: boolean }
  | { error: string; statusCode: number };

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

function toIso(value: Date | string | undefined | null): string | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toPaymentIdCandidates(id: string): Array<string | ObjectId> {
  const candidates: Array<string | ObjectId> = [id];
  if (ObjectId.isValid(id)) candidates.push(new ObjectId(id));
  return candidates;
}

function byPaymentIdFilter(id: string): Filter<Payment> {
  const objectId = ObjectId.isValid(id) ? new ObjectId(id) : null;
  return {
    $or: [
      ...(objectId ? [{ _id: objectId }] : []),
      { _id: id as unknown as ObjectId },
      { transactionId: id },
    ],
  };
}

function safeGatewayResponse(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object") return undefined;
  return value as Record<string, unknown>;
}

function serializePayment(doc: Payment & Record<string, unknown>): SerializedPayment {
  const result: SerializedPayment = {
    id: serializeId(doc._id),
    bookingId: serializeId(doc.bookingId),
    customerId: serializeId(doc.customerId),
    managerId: serializeId(doc.managerId),
    provider: doc.provider,
    transactionId: doc.transactionId || "",
    sessionId: doc.sessionId || "",
    amount: Number(doc.amount) || 0,
    currency: doc.currency || "usd",
    status: doc.status,
    verifiedAt: toIso(doc.verifiedAt),
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
  };
  if (doc.bookingNumber) result.bookingNumber = doc.bookingNumber;
  if (doc.stripeSessionId) result.stripeSessionId = doc.stripeSessionId;
  if (typeof doc.amountCents === "number") result.amountCents = doc.amountCents;
  if (doc.paymentMethod) result.paymentMethod = doc.paymentMethod;
  if (doc.gatewayResponse) result.gatewayResponse = safeGatewayResponse(doc.gatewayResponse);
  if (typeof doc.customerName === "string") result.customerName = doc.customerName;
  if (typeof doc.customerEmail === "string") result.customerEmail = doc.customerEmail;
  if (typeof doc.managerName === "string") result.managerName = doc.managerName;
  if (typeof doc.packageName === "string") result.packageName = doc.packageName;
  return result;
}

function enrichmentStages(): Document[] {
  return [
    {
      $lookup: {
        from: "user",
        let: { refId: "$customerId" },
        pipeline: [
          { $match: { $expr: { $eq: [{ $toString: "$_id" }, "$$refId"] } } },
          { $project: { _id: 1, name: 1, email: 1 } },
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
          { $project: { _id: 1, name: 1 } },
          { $limit: 1 },
        ],
        as: "_manager",
      },
    },
    {
      $lookup: {
        from: "bookings",
        let: { refId: "$bookingId" },
        pipeline: [
          { $match: { $expr: { $eq: [{ $toString: "$_id" }, { $toString: "$$refId" }] } } },
          { $project: { _id: 1, bookingNumber: 1, "packageSnapshot.name": 1, "packageSnapshot.image": 1 } },
          { $limit: 1 },
        ],
        as: "_booking",
      },
    },
    {
      $addFields: {
        _customer: { $arrayElemAt: ["$_customer", 0] },
        _manager: { $arrayElemAt: ["$_manager", 0] },
        _booking: { $arrayElemAt: ["$_booking", 0] },
      },
    },
    {
      $addFields: {
        customerName: "$_customer.name",
        customerEmail: "$_customer.email",
        managerName: "$_manager.name",
        bookingNumber: { $ifNull: ["$bookingNumber", "$_booking.bookingNumber"] },
        packageName: "$_booking.packageSnapshot.name",
      },
    },
  ];
}

async function enrichPayments(match: Record<string, unknown>): Promise<SerializedPayment[]> {
  const docs = await paymentCollection
    .aggregate<Payment & Record<string, unknown>>([{ $match: match }, ...enrichmentStages(), { $sort: { createdAt: -1 } }])
    .toArray();
  return docs.map(serializePayment);
}

function scopeForUser(user: AuthUser): Record<string, unknown> {
  if (user.role === "customer") return { customerId: user.id };
  if (user.role === "manager") return { managerId: user.id };
  return {};
}

const loadAllPayments = async (): Promise<SerializedPayment[]> => enrichPayments({});

const listPayments = async (
  user: AuthUser,
  query: PaymentListQuery,
): Promise<PaymentListResult> => {
  const page = parsePage(query.page, 1, 10000);
  const limit = parsePage(query.limit, 20, 50);
  const skip = (page - 1) * limit;
  const filter: Record<string, unknown> = { ...scopeForUser(user) };

  const status = trimmed(query.status);
  if (["pending", "paid", "failed", "refunded"].includes(status)) filter.status = status;

  const provider = trimmed(query.provider);
  if (["stripe", "sslcommerz"].includes(provider)) filter.provider = provider;

  const bookingId = trimmed(query.bookingId);
  if (bookingId) filter.bookingId = { $in: toPaymentIdCandidates(bookingId) };

  const search = trimmed(query.search);
  const regex = search ? { $regex: escapeRegex(search), $options: "i" } : null;

  const pipeline: Document[] = [{ $match: filter }, ...enrichmentStages()];
  if (regex) {
    pipeline.push({
      $match: {
        $or: [
          { transactionId: regex },
          { bookingNumber: regex },
          { customerName: regex },
          { customerEmail: regex },
          { managerName: regex },
          { packageName: regex },
        ],
      },
    });
  }

  const [result] = await paymentCollection
    .aggregate<{ items: Array<Payment & Record<string, unknown>>; total: Array<{ count: number }> }>([
      ...pipeline,
      {
        $facet: {
          items: [{ $sort: { createdAt: -1 } }, { $skip: skip }, { $limit: limit }],
          total: [{ $count: "count" }],
        },
      },
    ])
    .toArray();

  return {
    items: (result?.items || []).map(serializePayment),
    meta: {
      total: result?.total?.[0]?.count || 0,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil((result?.total?.[0]?.count || 0) / limit)),
    },
  };
};

const getPaymentForUser = async (
  id: string,
  user: AuthUser,
): Promise<{ payment?: SerializedPayment; notFound?: boolean; forbidden?: boolean }> => {
  const doc = await paymentCollection.findOne(byPaymentIdFilter(id));
  if (!doc) return { notFound: true };

  const isOwner =
    user.role === "admin" ||
    (user.role === "customer" && serializeId(doc.customerId) === user.id) ||
    (user.role === "manager" && serializeId(doc.managerId) === user.id);

  if (!isOwner) return { forbidden: true };

  const items = await enrichPayments({ _id: doc._id });
  return { payment: items[0] };
};

function sessionResponse(session: Stripe.Checkout.Session): Record<string, unknown> {
  return {
    stripeSessionId: session.id,
    checkoutStatus: session.status,
    paymentStatus: session.payment_status,
    amountTotal: session.amount_total,
    currency: session.currency,
    ...(typeof session.payment_intent === "string"
      ? { paymentIntentId: session.payment_intent }
      : session.payment_intent && typeof session.payment_intent === "object"
        ? { paymentIntentId: session.payment_intent.id }
        : {}),
  };
}

const createCheckoutSession = async (
  customerId: string,
  bookingIdRaw: unknown,
  customerEmail?: string,
): Promise<CheckoutResult> => {
  const stripe = getStripeClient();
  const bookingId = trimmed(bookingIdRaw);
  if (!bookingId) return { error: "Booking ID is required.", statusCode: 400 };

  const booking = await bookingCollection.findOne(byIdFilter(bookingId));
  if (!booking) return { error: "Booking not found.", statusCode: 404 };
  if (booking.customerId !== customerId) {
    return { error: "You can only pay for your own bookings.", statusCode: 403 };
  }
  if (booking.status !== "completed") {
    return {
      error: "Payment is available only after the catering manager marks this event as Completed.",
      statusCode: 409,
    };
  }
  if (booking.paymentStatus === "paid") {
    return { error: "This booking has already been paid in full.", statusCode: 409 };
  }

  const bookingCandidates = toPaymentIdCandidates(serializeId(booking._id));
  const paidExisting = await paymentCollection.findOne({
    bookingId: { $in: bookingCandidates },
    status: "paid",
  });
  if (paidExisting) {
    return { error: "This booking has already been paid in full.", statusCode: 409 };
  }

  // Reuse an open Checkout Session to avoid duplicate charges and stuck pending states.
  const pending = await paymentCollection.findOne(
    {
      bookingId: { $in: bookingCandidates },
      status: "pending",
      provider: "stripe",
      stripeSessionId: { $exists: true, $ne: "" },
    },
    { sort: { createdAt: -1 } },
  );
  if (pending?.stripeSessionId) {
    let existingSession: Stripe.Checkout.Session | null = null;
    try {
      existingSession = await stripe.checkout.sessions.retrieve(pending.stripeSessionId);
    } catch {
      existingSession = null;
    }
    if (
      existingSession &&
      existingSession.status === "open" &&
      existingSession.payment_status !== "paid" &&
      (!existingSession.expires_at || existingSession.expires_at * 1000 > Date.now())
    ) {
      if (existingSession.url) {
        const items = await enrichPayments({ _id: pending._id });
        return { checkoutUrl: existingSession.url, payment: items[0], reused: true };
      }
    }
    // Pending session expired or no longer open: mark failed and allow a fresh checkout.
    const now = new Date();
    await paymentCollection.updateOne(
      { _id: pending._id, status: "pending" },
      {
        $set: {
          status: "failed",
          updatedAt: now,
          gatewayResponse: { ...safeGatewayResponse(pending.gatewayResponse), reason: "checkout_session_expired" },
        },
      },
    );
  }

  // Atomic claim so two simultaneous requests cannot create two Checkout Sessions.
  const claim = await bookingCollection.updateOne(
    {
      _id: booking._id,
      status: "completed",
      paymentStatus: { $nin: ["paid", "pending"] },
    },
    { $set: { paymentStatus: "pending", updatedAt: new Date() } },
  );
  if (claim.matchedCount === 0) {
    return { error: "A payment is already in progress or completed for this booking.", statusCode: 409 };
  }

  const transactionId = `TXN-FF-${Date.now()}-${randomBytes(4).toString("hex").toUpperCase()}`;
  const amountCents = Math.round(Number(booking.totalAmount) * 100);
  const clientUrl = getClientUrl();
  const bookingKey = serializeId(booking._id);

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: customerEmail || undefined,
      client_reference_id: bookingKey,
      metadata: {
        bookingId: bookingKey,
        bookingNumber: booking.bookingNumber,
        customerId: booking.customerId,
        managerId: booking.managerId,
        transactionId,
      },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: STRIPE_CURRENCY,
            unit_amount: amountCents,
            product_data: {
              name: `FeastFlow Catering — ${booking.packageSnapshot?.name || "Catering Package"}`,
              description: `Booking ${booking.bookingNumber} · ${booking.guestCount} guests`,
            },
          },
        },
      ],
      success_url: `${clientUrl}/dashboard/customer/bookings/${encodeURIComponent(bookingKey)}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/dashboard/customer/bookings/${encodeURIComponent(bookingKey)}?payment=cancelled&session_id={CHECKOUT_SESSION_ID}`,
      expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
    });

    if (!session.url) {
      throw new Error("Stripe did not return a Checkout URL.");
    }

    const now = new Date();
    const payment: Payment = {
      bookingId: bookingKey,
      bookingNumber: booking.bookingNumber,
      customerId: booking.customerId,
      managerId: booking.managerId,
      provider: "stripe",
      transactionId,
      sessionId: session.id,
      stripeSessionId: session.id,
      amount: Number(booking.totalAmount),
      amountCents,
      currency: STRIPE_CURRENCY,
      status: "pending",
      paymentMethod: "stripe_checkout",
      gatewayResponse: sessionResponse(session),
      createdAt: now,
      updatedAt: now,
    };
    await paymentCollection.insertOne(payment);
    const items = await enrichPayments({ transactionId });
    return { checkoutUrl: session.url, payment: items[0] };
  } catch (error) {
    console.error("[payment] Stripe checkout creation failed", error);
    // Release the booking so the customer can retry safely.
    await bookingCollection.updateOne(
      { _id: booking._id, paymentStatus: "pending" },
      { $set: { paymentStatus: "unpaid", updatedAt: new Date() } },
    );
    return {
      error: "Unable to start Stripe Checkout. Please try again shortly.",
      statusCode: 502,
    };
  }
};

/**
 * Shared settlement logic used by both backend Checkout Session verification
 * and the future Stripe webhook handler. Never trusts client-reported status.
 */
export async function settleStripeSession(
  session: Stripe.Checkout.Session,
): Promise<{
  settled: boolean;
  alreadySettled?: boolean;
  unpaid?: boolean;
  expired?: boolean;
  payment?: SerializedPayment;
  bookingId?: string;
  error?: string;
}> {
  const stripeSessionId = session.id;
  const payment = await paymentCollection.findOne({
    $or: [{ stripeSessionId }, { sessionId: stripeSessionId }],
  });
  if (!payment) return { error: "No matching payment transaction found.", settled: false };

  const bookingId = serializeId(session.metadata?.bookingId || session.client_reference_id || payment.bookingId);
  const booking = await bookingCollection.findOne(byIdFilter(bookingId));
  if (!booking) return { error: "Booking associated with this payment was not found.", settled: false };

  const now = new Date();
  if (session.payment_status === "paid") {
    if (session.amount_total != null && payment.amountCents != null && session.amount_total !== payment.amountCents) {
      return { error: "Payment amount does not match the booking total.", settled: false };
    }
    if (session.currency && session.currency.toLowerCase() !== STRIPE_CURRENCY) {
      return { error: "Unexpected payment currency.", settled: false };
    }

    if (payment.status === "paid") {
      await bookingCollection.updateOne(
        { _id: booking._id, status: "completed", paymentStatus: { $ne: "paid" } },
        { $set: { paymentStatus: "paid", updatedAt: now } },
      );
      const items = await enrichPayments({ _id: payment._id });
      return { settled: true, alreadySettled: true, payment: items[0], bookingId };
    }

    // Ensure no other paid payment exists for this booking (unique index is the final guard).
    const duplicatePaid = await paymentCollection.findOne({
      bookingId: { $in: toPaymentIdCandidates(bookingId) },
      status: "paid",
      _id: { $ne: payment._id },
    });
    if (duplicatePaid) {
      return { error: "This booking has already been paid in full.", settled: false };
    }

    const updatedPayment = await paymentCollection.findOneAndUpdate(
      { _id: payment._id, status: { $ne: "paid" } },
      {
        $set: {
          status: "paid",
          verifiedAt: now,
          updatedAt: now,
          bookingNumber: booking.bookingNumber,
          gatewayResponse: sessionResponse(session),
        },
      },
      { returnDocument: "after" },
    );
    if (!updatedPayment) {
      return { error: "This booking has already been paid in full.", settled: false };
    }

    await bookingCollection.updateOne(
      { _id: booking._id, status: "completed", paymentStatus: { $ne: "paid" } },
      { $set: { paymentStatus: "paid", updatedAt: now } },
    );
    const items = await enrichPayments({ _id: payment._id });
    return { settled: true, payment: items[0], bookingId };
  }

  if (session.status === "expired" || (session.status === "complete" && session.payment_status !== "paid")) {
    const failResult = await paymentCollection.updateOne(
      { _id: payment._id, status: "pending" },
      {
        $set: {
          status: "failed",
          updatedAt: now,
          gatewayResponse: {
            ...safeGatewayResponse(payment.gatewayResponse),
            ...sessionResponse(session),
            reason: "checkout_session_expired",
          },
        },
      },
    );
    if (failResult.modifiedCount > 0) {
      await bookingCollection.updateOne(
        { _id: booking._id, status: "completed", paymentStatus: "pending" },
        { $set: { paymentStatus: "unpaid", updatedAt: now } },
      );
    }
    const items = await enrichPayments({ _id: payment._id });
    return { settled: false, expired: true, payment: items[0], bookingId };
  }

  return { settled: false, unpaid: true, bookingId };
}

const verifyCheckoutSession = async (
  sessionIdRaw: unknown,
  user: AuthUser,
): Promise<VerificationResult> => {
  const stripe = getStripeClient();
  const sessionId = trimmed(sessionIdRaw);
  if (!sessionId) return { error: "Stripe Checkout Session ID is required.", statusCode: 400 };

  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch (error) {
    console.error("[payment] Stripe session retrieval failed", error);
    return { error: "Unable to verify this payment session with Stripe.", statusCode: 502 };
  }

  const bookingId = serializeId(session.metadata?.bookingId || session.client_reference_id || "");
  const booking = bookingId ? await bookingCollection.findOne(byIdFilter(bookingId)) : null;
  if (!booking) return { error: "Booking associated with this payment was not found.", statusCode: 404 };
  if (user.role !== "admin" && booking.customerId !== user.id) {
    return { error: "You can only verify payments for your own bookings.", statusCode: 403 };
  }

  const result = await settleStripeSession(session);
  if (result.error) return { error: result.error, statusCode: 409 };
  if (result.expired) {
    return { error: "This Checkout Session expired. Please start a new payment.", statusCode: 409 };
  }
  if (!result.settled || !result.payment) {
    return {
      error: "Payment has not been completed yet. Please finish Stripe Checkout first.",
      statusCode: 402,
    };
  }
  return {
    payment: result.payment,
    bookingId: result.bookingId || bookingId,
    settled: true,
    alreadySettled: result.alreadySettled,
  };
};

const cancelCheckoutSession = async (
  sessionIdRaw: unknown,
  user: AuthUser,
): Promise<{ payment?: SerializedPayment; error?: string; statusCode?: number }> => {
  const stripe = getStripeClient();
  const sessionId = trimmed(sessionIdRaw);
  if (!sessionId) return { error: "Stripe Checkout Session ID is required.", statusCode: 400 };

  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    return { error: "Unable to retrieve this Checkout Session.", statusCode: 502 };
  }

  const payment = await paymentCollection.findOne({
    $or: [{ stripeSessionId: sessionId }, { sessionId }],
  });
  if (!payment) return { error: "Payment transaction not found.", statusCode: 404 };
  if (user.role !== "admin" && serializeId(payment.customerId) !== user.id) {
    return { error: "You can only cancel your own payment session.", statusCode: 403 };
  }
  if (payment.status === "paid") return { error: "This payment has already been completed.", statusCode: 409 };

  try {
    if (session.status === "open") await stripe.checkout.sessions.expire(sessionId);
  } catch {
    // Expiry may already have happened; continue to release local state.
  }

  const now = new Date();
  await paymentCollection.updateOne(
    { _id: payment._id, status: "pending" },
    {
      $set: {
        status: "failed",
        updatedAt: now,
        gatewayResponse: { ...safeGatewayResponse(payment.gatewayResponse), reason: "checkout_cancelled" },
      },
    },
  );
  await bookingCollection.updateOne(
    { ...byIdFilter(serializeId(payment.bookingId)), status: "completed", paymentStatus: "pending" },
    { $set: { paymentStatus: "unpaid", updatedAt: now } },
  );
  const items = await enrichPayments({ _id: payment._id });
  return { payment: items[0] };
};

/**
 * Not mounted yet. When STRIPE_WEBHOOK_SECRET is configured, mount a raw-body
 * route before express.json() in app.ts and forward the verified event here.
 */
export async function processStripeWebhookEvent(event: Stripe.Event) {
  if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
    return settleStripeSession(event.data.object as Stripe.Checkout.Session);
  }
  if (event.type === "checkout.session.expired" || event.type === "checkout.session.async_payment_failed") {
    return settleStripeSession(event.data.object as Stripe.Checkout.Session);
  }
  if (event.type === "charge.refunded") {
    const charge = event.data.object as Stripe.Charge;
    const paymentIntentId =
      typeof charge.payment_intent === "string"
        ? charge.payment_intent
        : charge.payment_intent?.id || "";
    if (!paymentIntentId) return { settled: false };
    const payments = await paymentCollection
      .find({ "gatewayResponse.paymentIntentId": paymentIntentId, status: "paid" })
      .toArray();
    for (const payment of payments) {
      const now = new Date();
      await paymentCollection.updateOne(
        { _id: payment._id, status: "paid" },
        { $set: { status: "refunded", updatedAt: now } },
      );
      await bookingCollection.updateOne(
        { ...byIdFilter(serializeId(payment.bookingId)), paymentStatus: "paid" },
        { $set: { paymentStatus: "refunded", updatedAt: now } },
      );
    }
    return { settled: payments.length > 0 };
  }
  return { settled: false };
}

export default {
  loadAllPayments,
  listPayments,
  getPaymentForUser,
  createCheckoutSession,
  verifyCheckoutSession,
  cancelCheckoutSession,
};
