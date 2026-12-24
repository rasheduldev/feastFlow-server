import cors from "cors";
import express, {} from "express";
import router from "./routes/index.js";
const app = express();
const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");
app.use(cors({
    origin: Array.from(new Set([clientUrl, "http://localhost:3000"])),
    credentials: true,
}));
// Webhook-ready: when STRIPE_WEBHOOK_SECRET is configured, mount the Stripe webhook
// with express.raw({ type: "application/json" }) BEFORE express.json() so the raw
// payload can be verified with constructWebhookEvent() and forwarded to
// processStripeWebhookEvent().
app.use(express.json({ limit: "1mb" }));
app.use("/api/v1", router);
app.get("/", (req, res) => {
    res.send("FeastFlow is running fine!");
});
export default app;
