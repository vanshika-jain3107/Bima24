import express from "express";
import helmet from "helmet";
import cors from "cors";
import cron from "node-cron";
import { env } from "./config/env.js";
import { generalLimiter } from "./middleware/rateLimit.js";
import { errorHandler } from "./middleware/errors.js";
import { profileRouter } from "./routes/profile.js";
import { policiesRouter } from "./routes/policies.js";
import { auditRouter } from "./routes/audit.js";
import { extractRouter } from "./routes/extract.js";
import { cronRouter } from "./routes/cron.js";
import { authRouter } from "./routes/auth.js";
import { runDailyReport } from "./jobs/dailyReport.js";
import { logger } from "./utils/logger.js";

const app = express();

// Trust reverse proxy (Cloudflare Tunnel / Nginx) so client IP and rate limit work reliably
app.set("trust proxy", 1);

// Debug request logging to server.log
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    try {
      import("fs").then((fs) => {
        fs.appendFileSync(
          "server.log",
          `[${new Date().toISOString()}] ${req.method} ${req.url} -> ${res.statusCode} (${Date.now() - start}ms)\n`
        );
      });
    } catch {}
  });
  next();
});

app.use(helmet());
app.use(cors()); // In native app clients CORS header is ignored, but allowed for local testing
app.use(express.json({ limit: "25mb" }));
app.use(generalLimiter);

// Health check
app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

// Routes
app.use("/api/auth", authRouter);
app.use("/api/profile", profileRouter);
app.use("/api/policies", policiesRouter);
app.get("/api/export.xlsx", (req, res, next) => {
  req.url = "/export.xlsx";
  policiesRouter(req, res, next);
});
app.use("/api/audit", auditRouter);
app.use("/api/extract", extractRouter);
app.use("/internal/cron", cronRouter);

// Centralized error handler
app.use(errorHandler);

if (process.env.NODE_ENV !== "test") {
  // Start HTTP server
  app.listen(env.PORT, () => {
    logger.info(`Bima24 server running on port ${env.PORT} in ${env.NODE_ENV} mode`);
  });

  // Section 0.1: Keep node-cron for always-on hosts and dev, alongside the external POST /internal/cron/daily-report
  const cronHour = env.DAILY_REPORT_HOUR_IST ?? 9;
  const cronExpr = `0 ${cronHour} * * *`;
  cron.schedule(
    cronExpr,
    async () => {
      logger.info("Executing scheduled node-cron daily renewal report");
      try {
        await runDailyReport();
      } catch (err) {
        logger.error({ err }, "Scheduled node-cron daily renewal report failed");
      }
    },
    { timezone: "Asia/Kolkata" }
  );
  logger.info(`Scheduled node-cron daily report at ${cronHour}:00 IST (timezone: Asia/Kolkata)`);
}

export { app };
