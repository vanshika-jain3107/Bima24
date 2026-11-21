import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { logger } from "../utils/logger.js";

export interface AppErrorOptions {
  code: string;
  statusCode: number;
  message: string;
  details?: unknown;
}

export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(opts: AppErrorOptions) {
    super(opts.message);
    this.name = "AppError";
    this.code = opts.code;
    this.statusCode = opts.statusCode;
    this.details = opts.details;
  }
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  // Duck-type check or direct instanceof AppError
  const maybeAppError = err as { code?: string; statusCode?: number; message?: string; details?: unknown } | undefined;
  if (err instanceof AppError || (maybeAppError?.statusCode && maybeAppError?.code)) {
    res.status(maybeAppError?.statusCode || 500).json({
      error: {
        code: maybeAppError?.code || "APP_ERROR",
        message: maybeAppError?.message || "An application error occurred",
        details: maybeAppError?.details,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request payload",
        details: err.errors,
      },
    });
    return;
  }

  // Handle Supabase PostgrestError (codes 23505, 23514, etc.)
  const postgrestErr = err as { code?: string; message?: string; details?: string; hint?: string } | undefined;
  if (postgrestErr?.code && typeof postgrestErr.code === "string" && postgrestErr.message) {
    let statusCode = 400;
    let code = "DATABASE_CONSTRAINT_ERROR";
    let message = postgrestErr.message;

    if (postgrestErr.code === "23505") {
      statusCode = 409;
      code = "DUPLICATE_RECORD";
      message = "Policy record already exists in database.";
    } else if (postgrestErr.code === "23514") {
      statusCode = 422;
      code = "INVALID_FIELD_CONSTRAINT";
      message = postgrestErr.message.includes("policies_dates_chk")
        ? "Renewal date must be after start date."
        : postgrestErr.message.includes("policies_phone_chk")
        ? "Invalid mobile number format."
        : postgrestErr.message;
    }

    logger.warn({ postgrestErr, path: _req.path }, "Database error returned to client");
    res.status(statusCode).json({
      error: {
        code,
        message,
        details: postgrestErr.details || postgrestErr.hint || undefined,
      },
    });
    return;
  }

  logger.error({ err, path: _req.path, method: _req.method }, "Unhandled server error");

  try {
    import("fs").then((fs) => {
      fs.appendFileSync(
        "server.log",
        `[${new Date().toISOString()}] UNHANDLED ERROR on ${_req.method} ${_req.path}: ${
          err instanceof Error ? err.stack || err.message : JSON.stringify(err)
        }\n`
      );
    });
  } catch {}

  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: err instanceof Error ? err.message : "An unexpected error occurred",
    },
  });
}
