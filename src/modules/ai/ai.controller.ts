import type { Request, Response } from "express";

import aiService from "./ai.service.ts";

const chat = async (req: Request, res: Response) => {
  try {
    const result = await aiService.chat(req.body ?? {});
    if ("error" in result) {
      res.status(result.statusCode).json({ success: false, message: result.error });
      return;
    }
    res.json({
      success: true,
      data: {
        reply: result.reply,
        suggestedPackages: result.suggestedPackages,
        model: result.model,
      },
    });
  } catch (error) {
    console.error("[ai]", error);
    res.status(500).json({
      success: false,
      message: "Unexpected error while talking to FeastFlow Assistant.",
    });
  }
};

export default {
  chat,
};
