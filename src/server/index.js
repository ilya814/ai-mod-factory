import "dotenv/config";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import morgan from "morgan";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { apiRouter } from "./routes.js";

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.APP_URL ? [process.env.APP_URL] : false }));
app.use(express.json({ limit: "2mb" }));
app.use(morgan("tiny"));
app.use("/api", apiRouter);
app.use(express.static(path.resolve(__dirname, "../../public")));
app.get("*", (_req, res) => res.sendFile(path.resolve(__dirname, "../../public/index.html")));

// Vercel imports this app as a serverless function. Keep the listener for local/standalone use only.
if (process.env.VERCEL !== "1") {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, "0.0.0.0", () => console.log(`AI Mod Factory listening on :${port}`));
}

export default app;
