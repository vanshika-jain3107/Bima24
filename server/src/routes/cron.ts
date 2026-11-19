import { Router, Request, Response } from "express";
import crypto from "crypto";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";
import { runDailyReport } from "../jobs/dailyReport.js";

export const cronRouter = Router();

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    // Prevent timing attack while maintaining safe compare
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

cronRouter.post("/daily-report", async (req: Request, res: Response) => {
  const incomingSecret = req.headers["x-cron-secret"];
  if (typeof incomingSecret !== "string" || !safeCompare(incomingSecret, env.CRON_SECRET)) {
    logger.warn("Unauthorized access attempt to daily-report cron endpoint");
    return res.status(401).json({
      error: {
        code: "UNAUTHORIZED",
        message: "Invalid or missing cron secret",
      },
    });
  }

  logger.info("Internal cron endpoint triggered: daily-report");

  try {
    const targetDate = typeof req.body?.targetDate === "string" ? req.body.targetDate : undefined;
    const summary = await runDailyReport(targetDate);

    return res.json({
      status: "ok",
      message: "Daily report completed successfully",
      ...summary,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to run daily report";
    logger.error({ err }, "Cron daily report failed with error");
    return res.status(500).json({
      error: {
        code: "CRON_EXECUTION_FAILED",
        message,
      },
    });
  }
});
