import "dotenv/config";

import Stripe from "stripe";

const secretKey = (process.env.STRIPE_SECRET_KEY || "").trim();

export const STRIPE_CURRENCY = "bdt";
export const isStripeConfigured = secretKey.startsWith("sk_");
export const stripe: Stripe | null = isStripeConfigured ? new Stripe(secretKey) : null;

export function getStripeClient(): Stripe {
  if (!stripe) {
    throw new Error(
      "Stripe is not configured. Set STRIPE_SECRET_KEY (test mode) in api/.env to enable payments.",
    );
  }
  return stripe;
}

export function getClientUrl(): string {
  return (process.env.CLIENT_URL || process.env.BETTER_AUTH_URL || "http://localhost:3000").replace(
    /\/$/,
    "",
  );
}

/**
 * Ready for a future webhook route. When enabled, mount the webhook handler
 * with express.raw({ type: "application/json" }) BEFORE express.json() in app.ts
 * so the raw payload is available for signature verification.
 */
export function constructWebhookEvent(rawBody: Buffer | string, signature: string): Stripe.Event | null {
  const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || "").trim();
  if (!webhookSecret || !stripe) return null;
  return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
}
