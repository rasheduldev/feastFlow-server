import paymentService, {} from "./payment.service.js";
function queryOf(req) {
    return req.query;
}
function sendError(res, error, message) {
    console.error("[payment]", error);
    res.status(500).json({ success: false, message });
}
const getAllPayments = async (req, res) => {
    try {
        const result = await paymentService.listPayments(req.authUser, queryOf(req));
        res.json({ success: true, data: result.items, meta: result.meta });
    }
    catch (error) {
        sendError(res, error, "Could not load payment records.");
    }
};
const getPayment = async (req, res) => {
    try {
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const result = await paymentService.getPaymentForUser(id, req.authUser);
        if (result.notFound) {
            res.status(404).json({ success: false, message: "Transaction not found." });
            return;
        }
        if (result.forbidden) {
            res.status(403).json({ success: false, message: "You do not have access to this transaction." });
            return;
        }
        res.json({ success: true, data: result.payment });
    }
    catch (error) {
        sendError(res, error, "Could not load transaction details.");
    }
};
const createCheckout = async (req, res) => {
    try {
        const result = await paymentService.createCheckoutSession(req.authUser.id, req.body?.bookingId, req.authUser.email);
        if ("error" in result) {
            res.status(result.statusCode).json({ success: false, message: result.error });
            return;
        }
        res.json({
            success: true,
            data: {
                checkoutUrl: result.checkoutUrl,
                payment: result.payment,
                reused: Boolean(result.reused),
            },
            message: result.reused
                ? "Resuming your existing Stripe Checkout session."
                : "Stripe Checkout session created.",
        });
    }
    catch (error) {
        sendError(res, error, "Could not start Stripe Checkout. Please try again.");
    }
};
const verifyPayment = async (req, res) => {
    try {
        const result = await paymentService.verifyCheckoutSession(req.query.session_id, req.authUser);
        if ("error" in result) {
            res.status(result.statusCode).json({ success: false, message: result.error });
            return;
        }
        res.json({
            success: true,
            data: {
                payment: result.payment,
                bookingId: result.bookingId,
                settled: result.settled,
                alreadySettled: Boolean(result.alreadySettled),
            },
            message: result.alreadySettled
                ? "This booking is already paid."
                : "Payment verified successfully. Booking status updated to Paid.",
        });
    }
    catch (error) {
        sendError(res, error, "Could not verify your payment.");
    }
};
const cancelCheckout = async (req, res) => {
    try {
        const result = await paymentService.cancelCheckoutSession(req.body?.sessionId, req.authUser);
        if (result.error) {
            res.status(result.statusCode || 400).json({ success: false, message: result.error });
            return;
        }
        res.json({ success: true, data: result.payment, message: "Checkout session cancelled." });
    }
    catch (error) {
        sendError(res, error, "Could not cancel this Checkout session.");
    }
};
export default {
    getAllPayments,
    getPayment,
    createCheckout,
    verifyPayment,
    cancelCheckout,
};
