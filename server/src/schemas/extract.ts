import { z } from "zod";

export const extractedRecordSchema = z.object({
  vehicleNumber: z.string().nullable(),
  insurerName: z.string().nullable(),
  policyType: z.string().nullable(),
  startDate: z.string().nullable(), // YYYY-MM-DD as read; Auditor validates
  renewalDate: z.string().nullable(),
  clientName: z.string().nullable(),
  clientPhone: z.string().nullable(),
  referenceName: z.string().nullable(),
  confidence: z.object({
    vehicleNumber: z.number().min(0).max(1),
    insurerName: z.number().min(0).max(1),
    startDate: z.number().min(0).max(1),
    renewalDate: z.number().min(0).max(1),
    clientName: z.number().min(0).max(1),
    clientPhone: z.number().min(0).max(1),
  }),
  rawText: z.string().nullable(), // source line for review
});

export type ExtractedRecord = z.infer<typeof extractedRecordSchema>;

export const extractResponseSchema = z.object({
  records: z.array(extractedRecordSchema).max(40),
  transcript: z.string().nullable(), // voice only
  documentNotes: z.string().nullable(), // e.g., "page is blurry at bottom"
});

export type ExtractResponse = z.infer<typeof extractResponseSchema>;
