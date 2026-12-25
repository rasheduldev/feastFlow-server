/**
 * Idempotent seed for bookings and payments covering every workflow state.
 * Uses only existing customers, managers, and active packages in MongoDB.
 *
 * Run: npm run seed:bookings  (from api/)
 */
import "dotenv/config";

import { createHash } from "node:crypto";

import { MongoClient, ObjectId } from "mongodb";
import Stripe from "stripe";

const dbName = process.env.MONGODB_DB_NAME || "feastFlowDB";
const mongoUri =
  process.env.MONGODB_URI ||
  `mongodb://${encodeURIComponent(process.env.DB_USER || "")}:${encodeURIComponent(process.env.DB_PASS || "")}` +
    "@ac-ymi5mug-shard-00-00.un2hjyf.mongodb.net:27017,ac-ymi5mug-shard-00-01.un2hjyf.mongodb.net:27017,ac-ymi5mug-shard-00-02.un2hjyf.mongodb.net:27017" +
    "/?ssl=true&replicaSet=atlas-114eeu-shard-0&authSource=admin&appName=Cluster0";

if (!process.env.MONGODB_URI && (!process.env.DB_USER || !process.env.DB_PASS)) {
  throw new Error("Missing MongoDB configuration in api/.env.");
}

const DAY = 24 * 60 * 60 * 1000;
const now = new Date();

const atDay = (offsetDays, hourUtc = 18) => {
  const d = new Date(now.getTime() + offsetDays * DAY);
  d.setUTCHours(hourUtc, 0, 0, 0);
  return d;
};

const isoDay = (date) => date.toISOString().slice(0, 10);

/** Deterministic 12-byte ObjectId so repeated seed runs never create duplicates. */
const seedObjectId = (key) =>
  new ObjectId(createHash("sha256").update(`feastflow-seed:${key}`).digest().subarray(0, 12));

const roundMoney = (value) => Math.round(value * 100) / 100;

const client = new MongoClient(mongoUri);
await client.connect();
const db = client.db(dbName);
const users = db.collection("user");
const packages = db.collection("packages");
const bookings = db.collection("bookings");
const payments = db.collection("payments");

try {
  const [allUsers, activePackages] = await Promise.all([
    users.find({}).toArray(),
    packages.find({ isDeleted: { $ne: true }, isActive: { $ne: false } }).toArray(),
  ]);

  const byId = (doc) => String(doc._id);
  const customers = allUsers.filter((u) => u.role === "customer");
  const managers = new Map(
    allUsers
      .filter((u) => u.role === "manager" && u.status !== "inactive")
      .map((u) => [byId(u), u]),
  );
  const usablePackages = new Map(
    activePackages
      .filter((p) => managers.has(String(p.managerId)))
      .map((p) => [byId(p), p]),
  );

  if (!customers.length || !managers.size || !usablePackages.size) {
    throw new Error("Seed requires existing customers, active managers, and active packages with valid managers.");
  }

  const customerByName = (name) => {
    const user = customers.find((u) => u.name === name);
    if (!user) throw new Error(`Expected existing customer "${name}" not found.`);
    return byId(user);
  };

  const customerIds = {
    john: customerByName("John Wick"),
    nasim: customerByName("Nasimu Islam"),
    sayem: customerByName("Sayem Hossen"),
  };

  const byPackageName = (name) => {
    const pkg = activePackages.find((p) => p.name === name && managers.has(String(p.managerId)));
    if (!pkg) throw new Error(`Expected active package "${name}" with a valid manager not found.`);
    return pkg;
  };

  let insertedBookings = 0;
  let insertedPayments = 0;

  const upsertBooking = async (spec) => {
    const pkg = byPackageName(spec.packageName);
    const manager = managers.get(String(pkg.managerId));
    const customerId = customerIds[spec.customer];
    const managerId = byId(manager);
    const bookingId = seedObjectId(`booking-${spec.key}`);
    const createdAt = atDay(spec.createdDaysAgo, 10);
    const eventDate = atDay(spec.eventDaysFromNow, 18);
    const totalAmount = roundMoney(Number(pkg.pricePerPerson) * spec.guestCount);

    const history = [{ status: "pending", changedBy: customerId, changedAt: createdAt }];
    let stepTime = new Date(createdAt.getTime() + 3 * 60 * 60 * 1000);
    for (const status of spec.progress || []) {
      const entry = {
        status,
        changedBy: status === "cancelled" ? customerId : managerId,
        changedAt: stepTime,
        ...(status === "rejected" && spec.rejectionReason ? { note: spec.rejectionReason } : {}),
      };
      history.push(entry);
      stepTime = new Date(stepTime.getTime() + 12 * 60 * 60 * 1000);
    }

    const lastChange = history[history.length - 1];
    const doc = {
      _id: bookingId,
      bookingNumber: `FF-SEED-${spec.number}`,
      customerId,
      managerId,
      packageId: byId(pkg),
      packageSnapshot: {
        name: pkg.name,
        image: pkg.image || "",
        categoryName: pkg.categoryName || "",
        pricePerPerson: Number(pkg.pricePerPerson),
        minimumGuestCount: Number(pkg.minimumGuestCount),
        menuItems: Array.isArray(pkg.menuItems) ? pkg.menuItems : [],
      },
      eventType: spec.eventType || pkg.categoryName || "Catering Event",
      eventDate,
      eventLocation: spec.eventLocation,
      guestCount: spec.guestCount,
      specialInstructions: spec.specialInstructions || "",
      totalAmount,
      currency: "bdt",
      status: spec.status,
      paymentStatus: spec.paymentStatus || "unpaid",
      statusHistory: history,
      ...(spec.rejectionReason ? { rejectionReason: spec.rejectionReason } : {}),
      createdAt,
      updatedAt: lastChange.changedAt,
    };

    const result = await bookings.updateOne({ _id: bookingId }, { $setOnInsert: doc }, { upsert: true });
    if (result.upsertedCount > 0) insertedBookings++;
    return { ...doc, inserted: result.upsertedCount > 0 };
  };

  const upsertPayment = async (spec, booking) => {
    const bookingId = booking._id;
    const paymentId = seedObjectId(`payment-${spec.key}`);
    const amount = booking.totalAmount;
    const amountCents = Math.round(amount * 100);
    const verifiedAt = spec.status === "paid" || spec.status === "refunded" ? atDay(-(spec.verifiedDaysAgo || 1), 20) : undefined;
    const createdAt = verifiedAt ? new Date(verifiedAt.getTime() - 15 * 60 * 1000) : atDay(-(spec.createdDaysAgo || 1), 14);
    const updatedAt = spec.status === "refunded" ? atDay(-(spec.refundedDaysAgo || 0), 11) : verifiedAt || createdAt;

    const doc = {
      _id: paymentId,
      bookingId,
      bookingNumber: booking.bookingNumber,
      customerId: booking.customerId,
      managerId: booking.managerId,
      provider: "stripe",
      transactionId: `TXN-FF-SEED-${spec.number}`,
      sessionId: spec.sessionId || `cs_test_seed_${spec.key}`,
      stripeSessionId: spec.sessionId || `cs_test_seed_${spec.key}`,
      amount,
      amountCents,
      currency: "bdt",
      status: spec.status,
      paymentMethod: "stripe_checkout",
      gatewayResponse: {
        seedData: true,
        checkoutStatus: spec.status === "pending" ? "open" : "complete",
        paymentStatus: spec.status === "paid" ? "paid" : spec.status === "refunded" ? "paid" : "unpaid",
        amountTotal: amountCents,
        currency: "bdt",
        ...(spec.gatewayReason ? { reason: spec.gatewayReason } : {}),
        ...(spec.status === "refunded" ? { refunded: true } : {}),
      },
      ...(verifiedAt ? { verifiedAt } : {}),
      createdAt,
      updatedAt,
    };

    const result = await payments.updateOne({ _id: paymentId }, { $setOnInsert: doc }, { upsert: true });
    if (result.upsertedCount > 0) insertedPayments++;
    return result.upsertedCount > 0;
  };

  const sampleBookings = [
    {
      key: "01", number: "0001", customer: "john",
      packageName: "Classic Bengali Wedding Buffet", guestCount: 120,
      eventDaysFromNow: 45, createdDaysAgo: 4,
      eventLocation: "Banani International School Ground, Dhaka",
      specialInstructions: "Please include a dedicated vegetarian buffet counter and halal certification.",
      status: "pending", paymentStatus: "unpaid", progress: [],
    },
    {
      key: "02", number: "0002", customer: "sayem",
      packageName: "Kids' Birthday Fun Feast", guestCount: 25,
      eventDaysFromNow: 30, createdDaysAgo: 3,
      eventLocation: "Family Residence, Uttara Sector 7, Dhaka",
      specialInstructions: "Birthday cake table at 7 PM; please avoid spicy dishes for kids.",
      status: "pending", paymentStatus: "unpaid", progress: [],
    },
    {
      key: "03", number: "0003", customer: "nasim",
      packageName: "Grand Royal Reception Feast", guestCount: 150,
      eventDaysFromNow: 20, createdDaysAgo: 12,
      eventLocation: "The Grand Ballroom, Gulshan Avenue, Dhaka",
      specialInstructions: "Stage-side service for 12 VIP guests.",
      status: "rejected", paymentStatus: "unpaid",
      progress: ["rejected"],
      rejectionReason: "The venue is outside our service coverage for this package. Please choose an in-city venue or a different package.",
    },
    {
      key: "04", number: "0004", customer: "john",
      packageName: "Executive Corporate Breakfast", guestCount: 30,
      eventDaysFromNow: 15, createdDaysAgo: 9,
      eventLocation: "Tech Park Conference Center, Sylhet",
      specialInstructions: "Need setup completed by 8:00 AM.",
      status: "cancelled", paymentStatus: "unpaid",
      progress: ["cancelled"],
    },
    {
      key: "05", number: "0005", customer: "nasim",
      packageName: "Intimate Nikah & Walima Feast", guestCount: 60,
      eventDaysFromNow: 25, createdDaysAgo: 8,
      eventLocation: "Natiparitan Banquet Hall, Dhanmondi, Dhaka",
      specialInstructions: "Separate seating arrangement for family elders.",
      status: "confirmed", paymentStatus: "unpaid",
      progress: ["confirmed"],
    },
    {
      key: "06", number: "0006", customer: "sayem",
      packageName: "Conference Buffet Lunch", guestCount: 45,
      eventDaysFromNow: 12, createdDaysAgo: 14,
      eventLocation: "Bashundhara Convention Center, Dhaka",
      specialInstructions: "Include gluten-free options and bottled water at each table.",
      status: "preparation", paymentStatus: "unpaid",
      progress: ["confirmed", "preparation"],
    },
    {
      key: "07", number: "0007", customer: "john",
      packageName: "Annual Corporate Gala Dinner", guestCount: 90,
      eventDaysFromNow: 5, createdDaysAgo: 20,
      eventLocation: "Radisson Blu Ballroom, Gulshan, Dhaka",
      specialInstructions: "Live carving station and a mocktail bar are required.",
      status: "in_progress", paymentStatus: "unpaid",
      progress: ["confirmed", "preparation", "in_progress"],
    },
    {
      key: "08", number: "0008", customer: "nasim",
      packageName: "Garden BBQ & Lawn Lunch", guestCount: 40,
      eventDaysFromNow: -10, createdDaysAgo: 32,
      eventLocation: "Green View Lawn, Mohammadpur, Dhaka",
      specialInstructions: "Outdoor canopy setup requested.",
      status: "completed", paymentStatus: "unpaid",
      progress: ["confirmed", "preparation", "in_progress", "completed"],
    },
    {
      key: "09", number: "0009", customer: "sayem",
      packageName: "Lakeside Picnic Spread", guestCount: 20,
      eventDaysFromNow: -18, createdDaysAgo: 40,
      eventLocation: "Bashundhara Lake Side Park, Dhaka",
      specialInstructions: "Pack picnic boxes for 20 guests.",
      status: "completed", paymentStatus: "unpaid",
      progress: ["confirmed", "preparation", "in_progress", "completed"],
      payment: { key: "09", number: "0009", status: "failed", gatewayReason: "checkout_session_expired", createdDaysAgo: 17 },
    },
    {
      key: "10", number: "0010", customer: "john",
      packageName: "Milestone Birthday Dinner", guestCount: 35,
      eventDaysFromNow: -25, createdDaysAgo: 48,
      eventLocation: "Private Dining Hall, Dhanmondi, Dhaka",
      specialInstructions: "Please coordinate dessert plating with the cake vendor.",
      status: "completed", paymentStatus: "paid",
      progress: ["confirmed", "preparation", "in_progress", "completed"],
      payment: { key: "10", number: "0010", status: "paid", verifiedDaysAgo: 24 },
    },
    {
      key: "11", number: "0011", customer: "nasim",
      packageName: "Traditional Family Reunion Feast", guestCount: 50,
      eventDaysFromNow: -40, createdDaysAgo: 62,
      eventLocation: "Family Courtyard, Mirpur DOHS, Dhaka",
      specialInstructions: "Traditional Bengali dessert selection requested.",
      status: "completed", paymentStatus: "paid",
      progress: ["confirmed", "preparation", "in_progress", "completed"],
      payment: { key: "11", number: "0011", status: "paid", verifiedDaysAgo: 39 },
    },
    {
      key: "12", number: "0012", customer: "sayem",
      packageName: "Homestyle Sunday Brunch", guestCount: 18,
      eventDaysFromNow: -55, createdDaysAgo: 76,
      eventLocation: "Residence, Baridhara DOHS, Dhaka",
      specialInstructions: "Family breakfast with fresh juices.",
      status: "completed", paymentStatus: "refunded",
      progress: ["confirmed", "preparation", "in_progress", "completed"],
      payment: { key: "12", number: "0012", status: "refunded", verifiedDaysAgo: 54, refundedDaysAgo: 51 },
    },
    {
      key: "13", number: "0013", customer: "john",
      packageName: "Product Launch Canapé Mix", guestCount: 40,
      eventDaysFromNow: -3, createdDaysAgo: 25,
      eventLocation: "Startup Hub Auditorium, Gulshan, Dhaka",
      specialInstructions: "Passed canapés during the 6 PM networking hour.",
      status: "completed", paymentStatus: "unpaid",
      progress: ["confirmed", "preparation", "in_progress", "completed"],
      payment: { key: "13", number: "0013", status: "pending", stripeCheckout: true },
    },
  ];

  const stripeKey = (process.env.STRIPE_SECRET_KEY || "").trim();
  const stripe = stripeKey.startsWith("sk_") ? new Stripe(stripeKey) : null;
  const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");

  for (const spec of sampleBookings) {
    const booking = await upsertBooking(spec);
    console.log(`${booking.inserted ? "INSERTED" : "EXISTS  "} booking ${booking.bookingNumber} [${booking.status}/${booking.paymentStatus}] ${booking.packageSnapshot.name} · $${booking.totalAmount}`);

    if (!spec.payment) continue;

    let sessionId;
    if (spec.payment.stripeCheckout) {
      if (!booking.inserted || !stripe) continue;
      try {
        const session = await stripe.checkout.sessions.create({
          mode: "payment",
          client_reference_id: String(booking._id),
          metadata: {
            bookingId: String(booking._id),
            bookingNumber: booking.bookingNumber,
            customerId: booking.customerId,
            managerId: booking.managerId,
            transactionId: `TXN-FF-SEED-${spec.payment.number}`,
            seedData: "true",
          },
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "bdt",
                unit_amount: Math.round(booking.totalAmount * 100),
                product_data: {
                  name: `FeastFlow Catering — ${booking.packageSnapshot.name}`,
                  description: `Booking ${booking.bookingNumber} · ${booking.guestCount} guests`,
                },
              },
            },
          ],
          success_url: `${clientUrl}/dashboard/customer/bookings/${encodeURIComponent(String(booking._id))}?payment=success&session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${clientUrl}/dashboard/customer/bookings/${encodeURIComponent(String(booking._id))}?payment=cancelled&session_id={CHECKOUT_SESSION_ID}`,
          expires_at: Math.floor(Date.now() / 1000) + 60 * 60,
        });
        sessionId = session.id;
      } catch (error) {
        console.warn("  [warn] Could not create live seed Checkout Session; leaving booking awaiting payment:", error.message);
        continue;
      }
    }

    const paymentInserted = await upsertPayment(spec.payment, booking);
    console.log(`${paymentInserted ? "INSERTED" : "EXISTS  "} payment TXN-FF-SEED-${spec.payment.number} [${spec.payment.status}] $${booking.totalAmount}${sessionId ? ` (${sessionId})` : ""}`);

    if (sessionId) {
      await bookings.updateOne(
        { _id: booking._id, paymentStatus: "unpaid" },
        { $set: { paymentStatus: "pending", updatedAt: new Date() } },
      );
    }
  }

  console.log(`\nSeed complete: ${insertedBookings} new bookings, ${insertedPayments} new payments.`);
} finally {
  await client.close();
}
