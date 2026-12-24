import bookingService, {} from "./booking.service.js";
function queryOf(req) {
    return req.query;
}
function sendValidationErrors(res, errors) {
    res.status(400).json({
        success: false,
        message: errors[0]?.message || "Invalid booking details.",
        errors,
    });
}
function sendError(res, error, message) {
    console.error("[booking]", error);
    res.status(500).json({ success: false, message });
}
const createBooking = async (req, res) => {
    try {
        const customerId = req.authUser.id;
        const result = await bookingService.createBooking(customerId, req.body ?? {});
        if (result.errors) {
            sendValidationErrors(res, result.errors);
            return;
        }
        if (result.message) {
            res.status(409).json({ success: false, message: result.message });
            return;
        }
        res.status(201).json({
            success: true,
            data: result.booking,
            message: "Booking request submitted successfully. Your catering manager will review it shortly.",
        });
    }
    catch (error) {
        sendError(res, error, "Could not submit your booking request. Please try again.");
    }
};
const getMyBookings = async (req, res) => {
    try {
        const result = await bookingService.listCustomerBookings(req.authUser.id, queryOf(req));
        res.json({ success: true, data: result.items, meta: result.meta });
    }
    catch (error) {
        sendError(res, error, "Could not load your bookings.");
    }
};
const getManagerBookings = async (req, res) => {
    try {
        const result = await bookingService.listManagerBookings(req.authUser.id, queryOf(req));
        res.json({ success: true, data: result.items, meta: result.meta });
    }
    catch (error) {
        sendError(res, error, "Could not load manager bookings.");
    }
};
const getAllBookings = async (req, res) => {
    try {
        const result = await bookingService.listAdminBookings(queryOf(req));
        res.json({ success: true, data: result.items, meta: result.meta });
    }
    catch (error) {
        sendError(res, error, "Could not load bookings.");
    }
};
const getBooking = async (req, res) => {
    try {
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const result = await bookingService.getBookingForUser(id, req.authUser);
        if (result.notFound) {
            res.status(404).json({ success: false, message: "Booking not found." });
            return;
        }
        if (result.forbidden) {
            res.status(403).json({ success: false, message: "You do not have access to this booking." });
            return;
        }
        res.json({ success: true, data: result.booking });
    }
    catch (error) {
        sendError(res, error, "Could not load booking details.");
    }
};
const cancelBooking = async (req, res) => {
    try {
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const result = await bookingService.cancelBooking(id, req.authUser.id);
        if (result.notFound) {
            res.status(404).json({ success: false, message: "Booking not found." });
            return;
        }
        if (result.forbidden) {
            res.status(403).json({ success: false, message: "You can only cancel your own bookings." });
            return;
        }
        if (result.invalidState) {
            res.status(409).json({
                success: false,
                message: "Only pending booking requests can be cancelled.",
            });
            return;
        }
        res.json({ success: true, data: result.booking, message: "Booking request cancelled." });
    }
    catch (error) {
        sendError(res, error, "Could not cancel this booking.");
    }
};
const respondToBooking = async (req, res) => {
    try {
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const result = await bookingService.respondToBooking(id, req.authUser.id, req.body?.decision, req.body?.reason);
        if (result.errors) {
            sendValidationErrors(res, result.errors);
            return;
        }
        if (result.notFound) {
            res.status(404).json({ success: false, message: "Booking not found." });
            return;
        }
        if (result.forbidden) {
            res.status(403).json({ success: false, message: "You can only respond to bookings for your own packages." });
            return;
        }
        if (result.invalidState) {
            res.status(409).json({ success: false, message: "This booking request has already been reviewed." });
            return;
        }
        const accepted = result.booking?.status === "confirmed";
        res.json({
            success: true,
            data: result.booking,
            message: accepted ? "Booking accepted and confirmed." : "Booking request rejected.",
        });
    }
    catch (error) {
        sendError(res, error, "Could not update this booking request.");
    }
};
const advanceProgress = async (req, res) => {
    try {
        const id = typeof req.params.id === "string" ? req.params.id : "";
        const result = await bookingService.advanceProgress(id, req.authUser.id);
        if (result.notFound) {
            res.status(404).json({ success: false, message: "Booking not found." });
            return;
        }
        if (result.forbidden) {
            res.status(403).json({ success: false, message: "You can only update your own events." });
            return;
        }
        if (result.invalidState) {
            res.status(409).json({
                success: false,
                message: "This event cannot be advanced from its current status.",
            });
            return;
        }
        const completed = result.booking?.status === "completed";
        res.json({
            success: true,
            data: result.booking,
            message: completed
                ? "Event marked as Completed. The customer can now pay the full amount."
                : "Event progress updated.",
        });
    }
    catch (error) {
        sendError(res, error, "Could not update event progress.");
    }
};
export default {
    createBooking,
    getMyBookings,
    getManagerBookings,
    getAllBookings,
    getBooking,
    cancelBooking,
    respondToBooking,
    advanceProgress,
};
