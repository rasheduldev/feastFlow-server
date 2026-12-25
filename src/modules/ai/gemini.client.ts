import "dotenv/config";

export type GeminiTurn = {
  role: "user" | "model";
  text: string;
};

export type GeminiResponse = {
  text: string;
  model: string;
};

const DEFAULT_MODEL = "gemini-2.5-flash";

export function getGeminiConfig() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  const model = (process.env.GEMINI_AI_MODEL || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  return {
    apiKey,
    model,
    isConfigured: apiKey.length > 0,
  };
}

export async function generateGeminiReply(params: {
  systemInstruction: string;
  contents: GeminiTurn[];
}): Promise<GeminiResponse> {
  const { apiKey, model, isConfigured } = getGeminiConfig();
  if (!isConfigured) {
    throw new Error("GEMINI_NOT_CONFIGURED");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  const body = JSON.stringify({
    systemInstruction: {
      parts: [{ text: params.systemInstruction }],
    },
    contents: params.contents.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    })),
    generationConfig: {
      temperature: 0.35,
      maxOutputTokens: 2048,
      responseMimeType: "application/json",
    },
  });

  const maxAttempts = 2;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);

    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body,
        signal: controller.signal,
      });

      const payload = (await res.json().catch(() => ({}))) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
        error?: { message?: string; status?: string; code?: number };
      };

      if (!res.ok) {
        if ((res.status === 503 || res.status === 429) && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        const msg = payload?.error?.message || `Gemini API returned status ${res.status}`;
        const err = new Error(msg);
        (err as Error & { statusCode?: number }).statusCode = res.status;
        throw err;
      }

      const parts = payload?.candidates?.[0]?.content?.parts || [];
      const text = parts
        .filter((p) => !p.thought)
        .map((p) => p.text || "")
        .join("")
        .trim();

      if (!text) {
        throw new Error("Gemini returned an empty response.");
      }

      return { text, model };
    } finally {
      clearTimeout(timeout);
    }
  }

  throw new Error("Gemini request failed after retries.");
}
