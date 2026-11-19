import { Router, Request, Response } from "express";
import crypto from "crypto";
import { env } from "../config/env.js";
import { logger } from "../utils/logger.js";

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

  // Daily report logic will be executed here (completed in Slice 6)
  return res.json({
    status: "ok",
    message: "Cron trigger received and verified",
    processed: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
  });
});
