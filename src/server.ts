import app from "./app.ts";
import { connectToMongoDB } from "./config/db.ts";
import { ensureBookingIndexes } from "./modules/booking/booking.model.ts";
import { ensurePaymentIndexes } from "./modules/payment/payment.model.ts";

app.listen(8000, () => {
  connectToMongoDB()
    .then(() => Promise.all([ensureBookingIndexes(), ensurePaymentIndexes()]))
    .then(() => console.log("MongoDB indexes ready"))
    .catch((error) => console.error("[server] Startup failed", error));
});
