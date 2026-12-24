import { db } from "../../config/db.js";
import { bookingCollection } from "../booking/booking.model.js";
import { packageCollection } from "../package/package.model.js";
import { paymentCollection } from "../payment/payment.model.js";
const userCollection = db.collection("user");
function userLookup(field, as) {
    return {
        $lookup: {
            from: "user",
            let: { refId: `$${field}` },
            pipeline: [
                { $match: { $expr: { $eq: [{ $toString: "$_id" }, "$$refId"] } } },
                { $project: { _id: 1, name: 1, email: 1 } },
                { $limit: 1 },
            ],
            as,
        },
    };
}
function realBookingMatch() {
    return {
        $lookup: {
            from: "bookings",
            let: { refId: "$bookingId" },
            pipeline: [
                { $match: { $expr: { $eq: [{ $toString: "$_id" }, { $toString: "$$refId" }] } } },
                { $project: { _id: 1 } },
                { $limit: 1 },
            ],
            as: "_booking",
        },
    };
}
/** Challenge 3: total bookings for each catering manager (aggregation pipeline). */
export async function bookingsPerManager(match = {}) {
    return bookingCollection
        .aggregate([
        { $match: match },
        {
            $group: {
                _id: "$managerId",
                totalBookings: { $sum: 1 },
                pending: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
                confirmed: {
                    $sum: {
                        $cond: [{ $in: ["$status", ["confirmed", "preparation", "in_progress", "completed"]] }, 1, 0],
                    },
                },
                completed: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
                totalBookingValue: { $sum: "$totalAmount" },
            },
        },
        userLookup("_id", "_manager"),
        {
            $project: {
                _id: 0,
                managerId: "$_id",
                managerName: { $ifNull: ["$_manager.name", "Unknown Manager"] },
                managerEmail: "$_manager.email",
                totalBookings: 1,
                pending: 1,
                confirmed: 1,
                completed: 1,
                totalBookingValue: 1,
            },
        },
        { $sort: { totalBookings: -1 } },
    ])
        .toArray();
}
/** Challenge 3: monthly revenue from verified paid payments (aggregation pipeline). */
export async function monthlyRevenue(match = {}) {
    return paymentCollection
        .aggregate([
        { $match: { status: "paid", ...match } },
        realBookingMatch(),
        { $match: { "_booking.0": { $exists: true } } },
        {
            $group: {
                _id: {
                    $dateToString: {
                        format: "%Y-%m",
                        date: {
                            $convert: {
                                input: "$verifiedAt",
                                to: "date",
                                onError: { $convert: { input: "$createdAt", to: "date", onError: new Date(0), onNull: new Date(0) } },
                                onNull: { $convert: { input: "$createdAt", to: "date", onError: new Date(0), onNull: new Date(0) } },
                            },
                        },
                    },
                },
                revenue: { $sum: "$amount" },
                transactions: { $sum: 1 },
            },
        },
        { $project: { _id: 0, month: "$_id", revenue: 1, transactions: 1 } },
        { $sort: { month: 1 } },
    ])
        .toArray();
}
/** Challenge 3: booking status distribution (aggregation pipeline). */
export async function bookingStatusDistribution(match = {}) {
    return bookingCollection
        .aggregate([
        { $match: match },
        {
            $group: {
                _id: "$status",
                count: { $sum: 1 },
                totalAmount: { $sum: "$totalAmount" },
            },
        },
        { $project: { _id: 0, status: "$_id", count: 1, totalAmount: 1 } },
        { $sort: { count: -1 } },
    ])
        .toArray();
}
/** Challenge 3: most popular catering packages (aggregation pipeline). */
export async function mostPopularPackages(limit = 6, match = {}) {
    return bookingCollection
        .aggregate([
        { $match: match },
        {
            $group: {
                _id: "$packageId",
                packageName: { $first: "$packageSnapshot.name" },
                packageImage: { $first: "$packageSnapshot.image" },
                categoryName: { $first: "$packageSnapshot.categoryName" },
                pricePerPerson: { $first: "$packageSnapshot.pricePerPerson" },
                bookingCount: { $sum: 1 },
                totalBookingValue: { $sum: "$totalAmount" },
                completedCount: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
            },
        },
        { $sort: { bookingCount: -1, totalBookingValue: -1 } },
        { $limit: Math.min(20, Math.max(1, limit)) },
        {
            $project: {
                _id: 0,
                packageId: "$_id",
                packageName: 1,
                packageImage: 1,
                categoryName: 1,
                pricePerPerson: 1,
                bookingCount: 1,
                totalBookingValue: 1,
                completedCount: 1,
            },
        },
    ])
        .toArray();
}
/** Challenge 3: platform-wide admin statistics (aggregation pipelines). */
export async function platformStats() {
    const [roleCounts, packageCounts, bookingCounts, revenue] = await Promise.all([
        userCollection
            .aggregate([
            { $group: { _id: "$role", count: { $sum: 1 } } },
        ])
            .toArray(),
        packageCollection
            .aggregate([
            { $match: { isDeleted: { $ne: true } } },
            {
                $group: {
                    _id: null,
                    totalPackages: { $sum: 1 },
                    activePackages: { $sum: { $cond: [{ $ne: ["$isActive", false] }, 1, 0] } },
                },
            },
        ])
            .toArray(),
        bookingCollection
            .aggregate([
            {
                $group: {
                    _id: null,
                    totalBookings: { $sum: 1 },
                    completedEvents: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
                    pendingRequests: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
                    awaitingPayment: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ["$status", "completed"] },
                                        { $nin: ["$paymentStatus", "paid", "refunded"] },
                                    ],
                                },
                                1,
                                0,
                            ],
                        },
                    },
                },
            },
        ])
            .toArray(),
        paymentCollection
            .aggregate([
            { $match: { status: "paid" } },
            realBookingMatch(),
            { $match: { "_booking.0": { $exists: true } } },
            {
                $group: {
                    _id: null,
                    totalRevenueReceived: { $sum: "$amount" },
                    successfulTransactions: { $sum: 1 },
                },
            },
        ])
            .toArray(),
    ]);
    const roleMap = new Map(roleCounts.map((r) => [r._id, r.count]));
    return {
        totalCustomers: roleMap.get("customer") || 0,
        totalManagers: roleMap.get("manager") || 0,
        totalAdmins: roleMap.get("admin") || 0,
        totalPackages: packageCounts[0]?.totalPackages || 0,
        activePackages: packageCounts[0]?.activePackages || 0,
        totalBookings: bookingCounts[0]?.totalBookings || 0,
        completedEvents: bookingCounts[0]?.completedEvents || 0,
        pendingRequests: bookingCounts[0]?.pendingRequests || 0,
        awaitingPaymentBookings: bookingCounts[0]?.awaitingPayment || 0,
        totalRevenueReceived: revenue[0]?.totalRevenueReceived || 0,
        successfulTransactions: revenue[0]?.successfulTransactions || 0,
    };
}
/** Challenge 3: completed bookings with an unpaid balance (aggregation pipeline). */
export async function awaitingPaymentBookings(match = {}) {
    const [result] = await bookingCollection
        .aggregate([
        { $match: { ...match, status: "completed", paymentStatus: { $nin: ["paid", "refunded"] } } },
        {
            $lookup: {
                from: "payments",
                let: { bookingKey: { $toString: "$_id" } },
                pipeline: [
                    {
                        $match: {
                            $expr: {
                                $and: [
                                    { $eq: [{ $toString: "$bookingId" }, "$$bookingKey"] },
                                    { $eq: ["$status", "paid"] },
                                ],
                            },
                        },
                    },
                    { $limit: 1 },
                ],
                as: "_paidPayments",
            },
        },
        { $match: { "_paidPayments.0": { $exists: false } } },
        userLookup("customerId", "_customer"),
        userLookup("managerId", "_manager"),
        {
            $project: {
                _id: 0,
                id: { $toString: "$_id" },
                bookingNumber: 1,
                customerId: 1,
                managerId: 1,
                customerName: "$_customer.name",
                customerEmail: "$_customer.email",
                managerName: "$_manager.name",
                packageName: "$packageSnapshot.name",
                eventDate: 1,
                guestCount: 1,
                totalAmount: 1,
                status: 1,
                paymentStatus: 1,
                updatedAt: 1,
            },
        },
        {
            $facet: {
                items: [{ $sort: { updatedAt: -1 } }, { $limit: 50 }],
                count: [{ $count: "total" }],
            },
        },
    ])
        .toArray();
    return {
        items: result?.items || [],
        count: result?.count?.[0]?.total || 0,
    };
}
/** Aggregation-backed manager overview statistics. */
export async function managerStats(managerId) {
    const match = { managerId };
    const [packages, bookings, revenue, pendingPayments, awaiting] = await Promise.all([
        packageCollection
            .aggregate([
            { $match: { managerId, isDeleted: { $ne: true } } },
            {
                $group: {
                    _id: null,
                    totalPackages: { $sum: 1 },
                    activePackages: { $sum: { $cond: [{ $ne: ["$isActive", false] }, 1, 0] } },
                },
            },
        ])
            .toArray(),
        bookingCollection
            .aggregate([
            { $match: match },
            {
                $group: {
                    _id: null,
                    totalBookingRequests: { $sum: 1 },
                    pendingRequests: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
                    confirmedBookings: {
                        $sum: {
                            $cond: [{ $in: ["$status", ["confirmed", "preparation", "in_progress", "completed"]] }, 1, 0],
                        },
                    },
                    completedEvents: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
                },
            },
        ])
            .toArray(),
        paymentCollection
            .aggregate([
            { $match: { managerId, status: "paid" } },
            realBookingMatch(),
            { $match: { "_booking.0": { $exists: true } } },
            {
                $group: {
                    _id: null,
                    totalRevenueReceived: { $sum: "$amount" },
                    successfulTransactions: { $sum: 1 },
                },
            },
        ])
            .toArray(),
        paymentCollection
            .aggregate([
            { $match: { managerId, status: "pending" } },
            {
                $group: {
                    _id: null,
                    pendingPayments: { $sum: "$amount" },
                    pendingTransactions: { $sum: 1 },
                },
            },
        ])
            .toArray(),
        awaitingPaymentBookings(match),
    ]);
    return {
        totalPackages: packages[0]?.totalPackages || 0,
        activePackages: packages[0]?.activePackages || 0,
        totalBookingRequests: bookings[0]?.totalBookingRequests || 0,
        pendingRequests: bookings[0]?.pendingRequests || 0,
        confirmedBookings: bookings[0]?.confirmedBookings || 0,
        completedEvents: bookings[0]?.completedEvents || 0,
        totalRevenueReceived: revenue[0]?.totalRevenueReceived || 0,
        successfulTransactions: revenue[0]?.successfulTransactions || 0,
        pendingPayments: pendingPayments[0]?.pendingPayments || 0,
        pendingTransactions: pendingPayments[0]?.pendingTransactions || 0,
        completedEventsAwaitingPayment: awaiting.count,
    };
}
/** Aggregation-backed customer overview statistics. */
export async function customerStats(customerId) {
    const [bookings, revenue] = await Promise.all([
        bookingCollection
            .aggregate([
            { $match: { customerId } },
            {
                $group: {
                    _id: null,
                    totalBookings: { $sum: 1 },
                    pendingRequests: { $sum: { $cond: [{ $eq: ["$status", "pending"] }, 1, 0] } },
                    confirmedBookings: {
                        $sum: {
                            $cond: [{ $in: ["$status", ["confirmed", "preparation", "in_progress", "completed"]] }, 1, 0],
                        },
                    },
                    completedEvents: { $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] } },
                },
            },
        ])
            .toArray(),
        paymentCollection
            .aggregate([
            { $match: { customerId, status: "paid" } },
            realBookingMatch(),
            { $match: { "_booking.0": { $exists: true } } },
            {
                $group: {
                    _id: null,
                    totalAmountPaid: { $sum: "$amount" },
                    successfulTransactions: { $sum: 1 },
                },
            },
        ])
            .toArray(),
    ]);
    return {
        totalBookings: bookings[0]?.totalBookings || 0,
        pendingRequests: bookings[0]?.pendingRequests || 0,
        confirmedBookings: bookings[0]?.confirmedBookings || 0,
        completedEvents: bookings[0]?.completedEvents || 0,
        totalAmountPaid: revenue[0]?.totalAmountPaid || 0,
        successfulTransactions: revenue[0]?.successfulTransactions || 0,
    };
}
export default {
    bookingsPerManager,
    monthlyRevenue,
    bookingStatusDistribution,
    mostPopularPackages,
    platformStats,
    awaitingPaymentBookings,
    managerStats,
    customerStats,
};
