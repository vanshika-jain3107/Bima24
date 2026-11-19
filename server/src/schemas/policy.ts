import { z } from "zod";
import { type AuditIssue } from "./audit.js";

export const PLATE_REGEX = /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/;
export const PHONE_REGEX = /^[6-9][0-9]{9}$/;

export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const [y, m, d] = s.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
  }, "Not a real calendar date");

export const policyInputSchema = z.object({
  clientId: z.string().uuid(),
  vehicleNumber: z
    .string()
    .nullable()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  insurerName: z.string().min(1).max(80),
  policyType: z.string().min(1).max(60),
  startDate: isoDate,
  renewalDate: isoDate,
  clientName: z.string().min(1).max(80),
  clientPhone: z
    .string()
    .nullable()
    .optional()
    .transform((v) => {
      if (!v || !v.trim()) return null;
      const cleaned = v.replace(/\D/g, "");
      return cleaned.length === 10 ? cleaned : null;
    }),
  referenceName: z
    .string()
    .max(80)
    .nullable()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
  source: z.enum(["manual", "pdf", "photo", "notebook", "voice"]),
  notes: z
    .string()
    .max(500)
    .nullable()
    .optional()
    .transform((v) => (v && v.trim() ? v.trim() : null)),
});

export type PolicyInput = z.infer<typeof policyInputSchema>;

export interface Policy extends PolicyInput {
  id: string;
  agentId: string;
  status: "active" | "renewed" | "lapsed" | "cancelled";
  auditFlags: AuditIssue[];
  createdAt: string;
  updatedAt: string;
}
