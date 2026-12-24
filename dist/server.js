import app from "./app.js";
import { connectToMongoDB } from "./config/db.js";
import { ensureBookingIndexes } from "./modules/booking/booking.model.js";
import { ensurePaymentIndexes } from "./modules/payment/payment.model.js";
app.listen(8000, () => {
    connectToMongoDB()
        .then(() => Promise.all([ensureBookingIndexes(), ensurePaymentIndexes()]))
        .then(() => console.log("MongoDB indexes ready"))
        .catch((error) => console.error("[server] Startup failed", error));
});
