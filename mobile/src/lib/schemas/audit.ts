import { z } from "zod";

export const auditIssueSchema = z.object({
  code: z.enum([
    "PLATE_INVALID",
    "PHONE_INVALID",
    "DATE_INVALID",
    "RENEWAL_BEFORE_START",
    "RENEWAL_GAP_UNUSUAL",
    "RENEWAL_IN_PAST",
    "DUPLICATE_ACTIVE_VEHICLE",
    "LOW_CONFIDENCE",
    "REQUIRED_MISSING",
  ]),
  severity: z.enum(["error", "warning"]), // error blocks saving
  field: z.string(),
  message: z.object({
    hi: z.string(),
    hinglish: z.string(),
    en: z.string(),
  }),
  suggestion: z.object({
    field: z.string(),
    value: z.string(),
  }).nullable(),
});

export type AuditIssue = z.infer<typeof auditIssueSchema>;
