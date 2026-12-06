import { z } from "zod";

const nullableStr = z
  .string()
  .nullish()
  .transform((v) => (v && v.trim().length > 0 ? v.trim() : null));

const confScore = z
  .number()
  .min(0)
  .max(1)
  .nullish()
  .transform((v) => (typeof v === "number" ? v : 0.7));

export const extractedRecordSchema = z.object({
  vehicleNumber: nullableStr,
  insurerName: nullableStr,
  policyType: nullableStr,
  startDate: nullableStr, // YYYY-MM-DD as read; Auditor validates
  renewalDate: nullableStr,
  clientName: nullableStr,
  clientPhone: nullableStr,
  referenceName: nullableStr,
  confidence: z
    .object({
      vehicleNumber: confScore,
      insurerName: confScore,
      startDate: confScore,
      renewalDate: confScore,
      clientName: confScore,
      clientPhone: confScore,
    })
    .nullish()
    .transform((c) => ({
      vehicleNumber: c?.vehicleNumber ?? 0.7,
      insurerName: c?.insurerName ?? 0.7,
      startDate: c?.startDate ?? 0.7,
      renewalDate: c?.renewalDate ?? 0.7,
      clientName: c?.clientName ?? 0.7,
      clientPhone: c?.clientPhone ?? 0.7,
    })),
  rawText: nullableStr, // source line for review
});

export type ExtractedRecord = z.infer<typeof extractedRecordSchema>;

export const extractResponseSchema = z.object({
  records: z.array(extractedRecordSchema).max(60),
  transcript: nullableStr, // voice only
  documentNotes: nullableStr, // e.g., "page is blurry at bottom"
});

export type ExtractResponse = z.infer<typeof extractResponseSchema>;
