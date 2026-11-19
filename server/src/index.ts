import express from "express";
import helmet from "helmet";
import cors from "cors";
import { env } from "./config/env.js";
import { generalLimiter } from "./middleware/rateLimit.js";
import { errorHandler } from "./middleware/errors.js";
import { profileRouter } from "./routes/profile.js";
import { policiesRouter } from "./routes/policies.js";
import { auditRouter } from "./routes/audit.js";
import { extractRouter } from "./routes/extract.js";
import { cronRouter } from "./routes/cron.js";
import { logger } from "./utils/logger.js";

const app = express();

app.use(helmet());
app.use(cors()); // In native app clients CORS header is ignored, but allowed for local testing
app.use(express.json({ limit: `${env.MAX_UPLOAD_MB}mb` }));
app.use(generalLimiter);

// Health check
app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

// Routes
app.use("/api/profile", profileRouter);
app.use("/api/policies", policiesRouter);
app.use("/api/audit", auditRouter);
app.use("/api/extract", extractRouter);
app.use("/internal/cron", cronRouter);

// Centralized error handler
app.use(errorHandler);

if (process.env.NODE_ENV !== "test") {
  app.listen(env.PORT, () => {
    logger.info(`Bima24 server running on port ${env.PORT} in ${env.NODE_ENV} mode`);
  });
}

export { app };
