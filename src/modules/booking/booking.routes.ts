import { Router } from "express";

import { authenticate } from "../../middlewares/auth.ts";
import { authorize } from "../../middlewares/authorize.ts";
import bookingController from "./booking.controller.ts";

export const bookingRouter = Router();

bookingRouter.post("/", authenticate, authorize("customer"), bookingController.createBooking);
bookingRouter.get("/mine", authenticate, authorize("customer"), bookingController.getMyBookings);
bookingRouter.get("/manager", authenticate, authorize("manager"), bookingController.getManagerBookings);
bookingRouter.get("/", authenticate, authorize("admin"), bookingController.getAllBookings);
bookingRouter.get("/:id", authenticate, authorize("customer", "manager", "admin"), bookingController.getBooking);
bookingRouter.patch("/:id/cancel", authenticate, authorize("customer"), bookingController.cancelBooking);
bookingRouter.patch("/:id/respond", authenticate, authorize("manager"), bookingController.respondToBooking);
bookingRouter.patch("/:id/progress", authenticate, authorize("manager"), bookingController.advanceProgress);
