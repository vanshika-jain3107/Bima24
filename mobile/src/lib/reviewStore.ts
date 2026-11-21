import { ExtractedRecord } from "./schemas/extract";
import { AuditIssue } from "./schemas/audit";
import { PolicyInput } from "./schemas/policy";
import { generateUUID } from "./uuid";

export interface ReviewItem {
  data: PolicyInput;
  issues: AuditIssue[];
  rawText?: string | null;
  confidence?: Record<string, number>;
  resolveDuplicateAction?: boolean;
}

let pendingItems: ReviewItem[] = [];

const NON_MOTOR_KEYWORDS = [
  "stock",
  "factory",
  "machine",
  "machinery",
  "shop",
  "godown",
  "fire",
  "health",
  "life",
  "plant",
  "office",
  "burglary",
];

function cleanTwFw(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/\b(tw|fw|two\s*wheeler|four\s*wheeler)\.?\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function setReviewItemsFromExtraction(
  records: ExtractedRecord[],
  audits: AuditIssue[][],
  source: "photo" | "pdf" | "notebook" | "voice" = "photo",
  transcript?: string | null
): void {
  pendingItems = records.map((rec, i) => {
    let cleanClientName = cleanTwFw(rec.clientName);
    let rawPlate = rec.vehicleNumber ? cleanTwFw(rec.vehicleNumber) : null;
    let detectedPolicyType = rec.policyType || "Comprehensive";

    // Detect if non-motor keyword was extracted into vehicleNumber
    if (
      rawPlate &&
      NON_MOTOR_KEYWORDS.some((kw) => rawPlate!.toLowerCase().includes(kw))
    ) {
      detectedPolicyType = rawPlate;
      rawPlate = null;
    }

    // Filter out false REQUIRED_MISSING errors for vehicleNumber if it's a non-motor policy
    const isNonMotor =
      !rawPlate ||
      NON_MOTOR_KEYWORDS.some((kw) => detectedPolicyType.toLowerCase().includes(kw));

    const itemIssues = (audits[i] || []).filter((issue) => {
      if (isNonMotor && issue.field === "vehicleNumber") {
        return false;
      }
      return true;
    });

    return {
      data: {
        clientId: generateUUID(),
        clientName: cleanClientName,
        clientPhone: rec.clientPhone || null,
        vehicleNumber: rawPlate || null,
        insurerName: rec.insurerName || "",
        policyType: detectedPolicyType,
        startDate: rec.startDate || "",
        renewalDate: rec.renewalDate || "",
        referenceName: rec.referenceName || null,
        source,
        notes: null,
      },
      issues: itemIssues,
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
