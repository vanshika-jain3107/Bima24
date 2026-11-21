import { Router, Request, Response, NextFunction } from "express";
import multer from "multer";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { extractLimiter } from "../middleware/rateLimit.js";
import { env } from "../config/env.js";
import { extractPolicyData } from "../ai/gemini.js";
import { auditRecord, ActiveVehicleRecord } from "../auditor/audit.js";
import { supabaseAdmin } from "../services/supabase.js";
import { AppError } from "../middleware/errors.js";

export const extractRouter = Router();

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/octet-stream",
  "image/jpeg",
  "image/jpg",
  "image/pjpeg",
  "image/png",
  "image/x-png",
  "image/webp",
  "image/heic",
  "image/heif",
  "audio/m4a",
  "audio/x-m4a",
  "audio/mp4",
  "audio/mpeg",
  "audio/wav",
  "audio/webm",
  "audio/aac",
  "audio/ogg",
  "audio/3gpp",
  "audio/3gp",
  "audio/amr",
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_MB * 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new AppError({
          code: "UNSUPPORTED_TYPE",
          statusCode: 415,
          message: `Unsupported file format (${file.mimetype}). Please upload a PDF or clear photo.`,
        })
      );
    }
  },
});

const sourceSchema = z.enum(["pdf", "photo", "notebook", "voice"]).default("photo");

extractRouter.post(
  "/",
  requireAuth,
  extractLimiter,
  (req: Request, res: Response, next: NextFunction) => {
    // If client sent JSON with base64, bypass multer
    if (req.is("application/json") || req.headers["content-type"]?.includes("application/json")) {
      return next();
    }
    upload.single("file")(req, res, (err: unknown) => {
      if (err) {
        if ((err as { code?: string }).code === "LIMIT_FILE_SIZE") {
          return next(
            new AppError({
              code: "FILE_TOO_LARGE",
              statusCode: 413,
              message: `File size exceeds ${env.MAX_UPLOAD_MB}MB limit`,
            })
          );
        }
        return next(err);
      }
      next();
    });
  },
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const agentId = req.agentId!;
      let buffer: Buffer;
      let rawMime: string;
      let filename: string;

      if (req.body && req.body.fileBase64) {
        buffer = Buffer.from(req.body.fileBase64, "base64");
        rawMime = req.body.mimeType || "application/pdf";
        filename = req.body.filename || "upload.pdf";
      } else if (req.file) {
        buffer = req.file.buffer;
        rawMime = req.file.mimetype;
        filename = req.file.originalname;
      } else {
        throw new AppError({
          code: "BAD_REQUEST",
          statusCode: 400,
          message: "No file was uploaded or provided in body",
        });
      }

      const sourceParsed = sourceSchema.safeParse(req.body.source);
      const source = sourceParsed.success ? sourceParsed.data : "photo";

      let mimeType = rawMime;
      if (mimeType === "image/jpg" || mimeType === "image/pjpeg") mimeType = "image/jpeg";
      if (mimeType === "image/x-png") mimeType = "image/png";
      if (
        filename.toLowerCase().endsWith(".pdf") ||
        (buffer.length >= 4 && buffer.slice(0, 4).toString() === "%PDF")
      ) {
        mimeType = "application/pdf";
      } else if (mimeType === "application/octet-stream") {
        mimeType = "image/jpeg";
      }

      // 1. Call Gemini to extract structured records
      const extraction = await extractPolicyData({
        buffer,
        mimeType,
        source,
      });

      // 2. Fetch existing active vehicles for auditor duplicate detection
      const { data: activeRows } = await supabaseAdmin
        .from("policies")
        .select("vehicle_number, client_name, client_id, id")
        .eq("agent_id", agentId)
        .eq("status", "active")
        .not("vehicle_number", "is", null);

      const activeVehicles: ActiveVehicleRecord[] = (activeRows || []).map((row) => ({
        vehicleNumber: String(row.vehicle_number),
        clientName: String(row.client_name),
        clientId: row.client_id ? String(row.client_id) : undefined,
        policyId: String(row.id),
      }));

      // 3. Run Auditor engine on each extracted record
      const audits = extraction.records.map((rec) => {
        return auditRecord(rec, { activeVehicles });
      });

      return res.json({
        records: extraction.records,
        transcript: extraction.transcript,
        documentNotes: extraction.documentNotes,
        audits,
      });
    } catch (err) {
      next(err);
      return;
    }
  }
);
