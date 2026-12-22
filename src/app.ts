import cors from "cors";
import express, { type Express, type Request, type Response } from "express";

import router from "./routes/index.ts";

const app: Express = express();

const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");
app.use(
  cors({
    origin: Array.from(new Set([clientUrl, "http://localhost:3000"])),
    credentials: true,
  }),
);
app.use(express.json({ limit: "1mb" }));

app.use("/api/v1", router);
app.get("/", (req: Request, res: Response) => {
  res.send("FeastFlow is running fine!");
});

export default app;
