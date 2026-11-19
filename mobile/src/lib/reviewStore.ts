import { ExtractedRecord } from "./schemas/extract.js";
import { AuditIssue } from "./schemas/audit.js";
import { PolicyInput } from "./schemas/policy.js";
import { generateUUID } from "./uuid.js";

export interface ReviewItem {
  data: PolicyInput;
  issues: AuditIssue[];
  rawText?: string | null;
  confidence?: Record<string, number>;
  resolveDuplicateAction?: boolean;
}

let pendingItems: ReviewItem[] = [];

export function setReviewItemsFromExtraction(
  records: ExtractedRecord[],
  audits: AuditIssue[][],
  source: "photo" | "pdf" | "notebook" | "voice" = "photo",
  transcript?: string | null
): void {
  pendingItems = records.map((rec, i) => {
    return {
      data: {
        clientId: generateUUID(),
        clientName: rec.clientName || "",
        clientPhone: rec.clientPhone || null,
        vehicleNumber: rec.vehicleNumber || null,
        insurerName: rec.insurerName || "",
        policyType: rec.policyType || "Comprehensive",
        startDate: rec.startDate || "",
        renewalDate: rec.renewalDate || "",
        referenceName: rec.referenceName || null,
        source,
        notes: null,
      },
      issues: audits[i] || [],
      rawText: source === "voice" && transcript ? transcript : rec.rawText,
      confidence: rec.confidence,
    };
  });
}

export function getPendingReviewItems(): ReviewItem[] {
  return pendingItems;
}

export function clearReviewItems(): void {
  pendingItems = [];
}
