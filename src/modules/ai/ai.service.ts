import { db } from "../../config/db.ts";
import { packageCollection, serializeId, type PackageDoc } from "../package/package.model.ts";
import { generateGeminiReply, getGeminiConfig, type GeminiTurn } from "./gemini.client.ts";

export type ChatHistoryItem = {
  role: "user" | "assistant";
  content: string;
};

export type ChatContextInput = {
  eventType?: unknown;
  guestCount?: unknown;
  budget?: unknown;
  preferences?: unknown;
};

export type ChatInput = {
  message?: unknown;
  context?: ChatContextInput;
  history?: unknown;
};

export type SuggestedPackage = {
  id: string;
  name: string;
  categoryName: string;
  pricePerPerson: number;
  minimumGuestCount: number;
  image: string;
};

export type ChatResult =
  | {
      reply: string;
      suggestedPackages: SuggestedPackage[];
      model: string;
    }
  | {
      error: string;
      statusCode: number;
    };

const userCollection = db.collection("user");

function trimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

async function loadAvailablePackages(): Promise<
  Array<{
    id: string;
    name: string;
    categoryName: string;
    description: string;
    pricePerPerson: number;
    minimumGuestCount: number;
    image: string;
    additionalInfo: string;
    menuItems: Array<{ name: string; foodCategory: string; description?: string }>;
  }>
> {
  const [packages, inactiveManagers] = await Promise.all([
    packageCollection
      .find({ isDeleted: { $ne: true }, isActive: { $ne: false } })
      .sort({ createdAt: -1 })
      .limit(50)
      .toArray(),
    userCollection
      .find({ role: "manager", status: "inactive" }, { projection: { _id: 1, id: 1 } })
      .toArray(),
  ]);

  const inactiveIds = new Set(
    inactiveManagers.map((m) => serializeId(m.id || m._id)),
  );

  return packages
    .filter((pkg: PackageDoc) => !inactiveIds.has(serializeId(pkg.managerId)))
    .map((pkg: PackageDoc) => ({
      id: serializeId(pkg._id),
      name: pkg.name,
      categoryName: pkg.categoryName || "Catering",
      description: (pkg.description || "").slice(0, 240),
      pricePerPerson: Number(pkg.pricePerPerson) || 0,
      minimumGuestCount: Number(pkg.minimumGuestCount) || 1,
      image: pkg.image || "",
      additionalInfo: (pkg.additionalInfo || "").slice(0, 200),
      menuItems: Array.isArray(pkg.menuItems)
        ? pkg.menuItems.map((m) => ({
            name: m.name,
            foodCategory: m.foodCategory || "",
            ...(m.description ? { description: m.description.slice(0, 120) } : {}),
          }))
        : [],
    }));
}

function buildSystemInstruction(
  packages: Awaited<ReturnType<typeof loadAvailablePackages>>,
): string {
  const catalogJson = JSON.stringify(packages);

  return `You are FeastFlow Assistant, a friendly, concise, and accurate AI catering assistant for the FeastFlow catering service platform.

PLATFORM POLICIES & WORKFLOW (for FAQs):
- Pricing: Every catering package has a fixed price per person (in BDT) and a minimum guest requirement. Total booking amount = pricePerPerson * guestCount, calculated and verified on the backend.
- Booking workflow: Customers browse packages -> click "Book This Package" -> submit event date, venue/location, guest count, and special instructions -> Catering Manager reviews and accepts or rejects -> Confirmed (no payment required yet) -> Preparation -> In Progress -> Completed.
- Payment workflow (Pay After Service Completion): Customers pay the full booking amount in a single transaction via Stripe Checkout ONLY after the Catering Manager marks the event as Completed. No advance/partial payments, no price negotiation or quotations. Customers can cancel a booking request while its status is Pending.

GROUNDING RULES (CRITICAL):
1. Use ONLY the packages in AVAILABLE_PACKAGES below and the platform policies above.
2. NEVER invent package names, prices, minimum guest counts, menu items, or availability.
3. If a customer asks for something not in AVAILABLE_PACKAGES or no package fits their exact budget/guest count, state that clearly and suggest the closest real options (or explain the gap).
4. When checking budget fit, compute estimated total = pricePerPerson * guestCount, and note that the final authoritative total is confirmed by the backend during booking.
5. Keep replies helpful, well-structured, and concise (under 180 words unless listing menu items).

AVAILABLE_PACKAGES:
${catalogJson}

OUTPUT FORMAT (STRICT JSON):
Respond with a valid JSON object matching:
{
  "reply": "Your helpful response to the customer.",
  "suggestedPackageIds": ["id1", "id2"]
}
Only include IDs from AVAILABLE_PACKAGES in suggestedPackageIds (0 to 3 most relevant packages).`;
}

function parseModelJson(raw: string): { reply: string; suggestedPackageIds: string[] } {
  const cleaned = raw
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const tryParse = (candidate: string) => {
    const parsed = JSON.parse(candidate) as {
      reply?: unknown;
      suggestedPackageIds?: unknown;
    };
    const reply =
      typeof parsed.reply === "string" && parsed.reply.trim() ? parsed.reply.trim() : raw;
    const suggestedPackageIds = Array.isArray(parsed.suggestedPackageIds)
      ? parsed.suggestedPackageIds.filter((id): id is string => typeof id === "string")
      : [];
    return { reply, suggestedPackageIds };
  };

  try {
    return tryParse(cleaned);
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      try {
        return tryParse(match[0]);
      } catch {
        // Fall through to plain text fallback.
      }
    }
    return { reply: raw, suggestedPackageIds: [] };
  }
}

function formatContextBlock(context?: ChatContextInput): string {
  if (!context || typeof context !== "object") return "";
  const parts: string[] = [];
  const eventType = trimmed(context.eventType);
  const preferences = trimmed(context.preferences);
  const guestCount = Number(context.guestCount);
  const budget = Number(context.budget);

  if (eventType) parts.push(`Event type: ${eventType}`);
  if (Number.isFinite(guestCount) && guestCount > 0) parts.push(`Estimated guests: ${guestCount}`);
  if (Number.isFinite(budget) && budget > 0) parts.push(`Total budget: ${budget} BDT`);
  if (preferences) parts.push(`Food preferences: ${preferences}`);

  return parts.length > 0 ? `\n\n[Customer Context]\n${parts.join("\n")}` : "";
}

const chat = async (input: ChatInput): Promise<ChatResult> => {
  const message = trimmed(input.message);
  if (!message) {
    return { error: "Please enter a message for FeastFlow Assistant.", statusCode: 400 };
  }
  if (message.length > 1500) {
    return { error: "Message is too long (maximum 1500 characters).", statusCode: 400 };
  }

  const config = getGeminiConfig();
  if (!config.isConfigured) {
    return {
      error: "FeastFlow Assistant is currently unavailable (Gemini API key is not configured).",
      statusCode: 503,
    };
  }

  const packages = await loadAvailablePackages();
  const packageMap = new Map(packages.map((p) => [p.id, p]));
  const systemInstruction = buildSystemInstruction(packages);

  const historyTurns: GeminiTurn[] = Array.isArray(input.history)
    ? input.history
        .filter(
          (item): item is ChatHistoryItem =>
            Boolean(item) &&
            typeof item === "object" &&
            ((item as ChatHistoryItem).role === "user" ||
              (item as ChatHistoryItem).role === "assistant") &&
            typeof (item as ChatHistoryItem).content === "string" &&
            (item as ChatHistoryItem).content.trim().length > 0,
        )
        .slice(-8)
        .map((item) => ({
          role: item.role === "assistant" ? "model" : "user",
          text: item.content.trim().slice(0, 1500),
        }))
    : [];

  const userPrompt = `${message}${formatContextBlock(input.context)}`;
  const contents: GeminiTurn[] = [...historyTurns, { role: "user", text: userPrompt }];

  try {
    const gemini = await generateGeminiReply({ systemInstruction, contents });
    const parsed = parseModelJson(gemini.text);

    const suggestedPackages: SuggestedPackage[] = [];
    const seen = new Set<string>();
    for (const id of parsed.suggestedPackageIds) {
      if (seen.has(id)) continue;
      const pkg = packageMap.get(id);
      if (!pkg) continue;
      seen.add(id);
      suggestedPackages.push({
        id: pkg.id,
        name: pkg.name,
        categoryName: pkg.categoryName,
        pricePerPerson: pkg.pricePerPerson,
        minimumGuestCount: pkg.minimumGuestCount,
        image: pkg.image,
      });
      if (suggestedPackages.length >= 3) break;
    }

    return {
      reply: parsed.reply,
      suggestedPackages,
      model: gemini.model,
    };
  } catch (error) {
    console.error("[ai] Gemini request failed:", error instanceof Error ? error.message : error);
    return {
      error: "FeastFlow Assistant could not generate a response right now. Please try again in a moment.",
      statusCode: 502,
    };
  }
};

export default {
  chat,
};
