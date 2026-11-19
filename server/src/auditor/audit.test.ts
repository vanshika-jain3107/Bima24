import { describe, it, expect } from "vitest";
import { auditRecord } from "./audit.js";

describe("Auditor Engine Unit Tests", () => {
  const baseValidRecord = {
    clientName: "Rajesh Sharma",
    clientPhone: "9829012345",
    vehicleNumber: "RJ14CA1234",
    insurerName: "ICICI Lombard",
    policyType: "Comprehensive",
    startDate: "2025-01-05",
    renewalDate: "2026-01-04",
  };

  describe("Plate validation & normalization", () => {
    it("passes for standard valid plates: RJ14CA1234, DL1CAB1234, MH12AB1234", () => {
      const plates = ["RJ14CA1234", "DL1CAB1234", "MH12AB1234"];
      for (const plate of plates) {
        const issues = auditRecord({ ...baseValidRecord, vehicleNumber: plate });
        const plateIssues = issues.filter((i) => i.field === "vehicleNumber");
        expect(plateIssues).toHaveLength(0);
      }
    });

    it("normalizes spaces and hyphens in plates", () => {
      const inputs = ["RJ 14 CA 1234", "dl-1cab-1234", "MH 12 AB 1234"];
      for (const raw of inputs) {
        const issues = auditRecord({ ...baseValidRecord, vehicleNumber: raw });
        const plateIssues = issues.filter((i) => i.field === "vehicleNumber");
        expect(plateIssues).toHaveLength(0);
      }
    });

    it("accepts valid Bharat (BH) series plates: 22BH1234AA", () => {
      const issues = auditRecord({ ...baseValidRecord, vehicleNumber: "22BH1234AA" });
      const plateIssues = issues.filter((i) => i.field === "vehicleNumber");
      expect(plateIssues).toHaveLength(0);
    });

    it("rejects malformed plates: RJ14CA123, 1234RJ", () => {
      const invalidPlates = ["RJ14CA123", "1234RJ"];
      for (const plate of invalidPlates) {
        const issues = auditRecord({ ...baseValidRecord, vehicleNumber: plate });
        const plateIssue = issues.find((i) => i.field === "vehicleNumber" && i.code === "PLATE_INVALID");
        expect(plateIssue).toBeDefined();
        expect(plateIssue?.severity).toBe("error");
      }
    });

    it("suggests OCR plate fixes for digit/character confusion", () => {
      // 'I' in last 4 digits should suggest '1'
      const issues = auditRecord({ ...baseValidRecord, vehicleNumber: "RJ14CAI234" });
      const plateIssue = issues.find((i) => i.field === "vehicleNumber" && i.code === "PLATE_INVALID");
      expect(plateIssue).toBeDefined();
      expect(plateIssue?.suggestion?.value).toBe("RJ14CA1234");
    });

    it("allows null vehicle number for non-motor policies like Health", () => {
      const issues = auditRecord({
        ...baseValidRecord,
        vehicleNumber: null,
        policyType: "Health",
      });
      const plateIssues = issues.filter((i) => i.field === "vehicleNumber");
      expect(plateIssues).toHaveLength(0);
    });
  });

  describe("Phone validation & normalization", () => {
    it("passes for valid 10-digit phone starting 6-9", () => {
      const issues = auditRecord({ ...baseValidRecord, clientPhone: "9829012345" });
      const phoneIssues = issues.filter((i) => i.field === "clientPhone");
      expect(phoneIssues).toHaveLength(0);
    });

    it("normalizes phone with +91, spaces, leading 0", () => {
      const variants = ["+91 98290 12345", "+919829012345", "09829012345", "98290 12345"];
      for (const phone of variants) {
        const issues = auditRecord({ ...baseValidRecord, clientPhone: phone });
        const phoneIssues = issues.filter((i) => i.field === "clientPhone");
        expect(phoneIssues).toHaveLength(0);
      }
    });

    it("rejects invalid phones: starting with 5, or short digits", () => {
      const invalidPhones = ["5829012345", "98290123"];
      for (const phone of invalidPhones) {
        const issues = auditRecord({ ...baseValidRecord, clientPhone: phone });
        const phoneIssue = issues.find((i) => i.field === "clientPhone" && i.code === "PHONE_INVALID");
        expect(phoneIssue).toBeDefined();
        expect(phoneIssue?.severity).toBe("error");
      }
    });

    it("flags missing phone as warning", () => {
      const issues = auditRecord({ ...baseValidRecord, clientPhone: null });
      const phoneIssue = issues.find((i) => i.field === "clientPhone");
      expect(phoneIssue).toBeDefined();
      expect(phoneIssue?.severity).toBe("warning");
      expect(phoneIssue?.code).toBe("REQUIRED_MISSING");
    });
  });

  describe("Date validation & terms", () => {
    it("passes for 1-year policy: start 2025-01-05, renewal 2026-01-04", () => {
      const issues = auditRecord(
        {
          ...baseValidRecord,
          startDate: "2025-01-05",
          renewalDate: "2026-01-04",
        },
        { currentDate: "2025-01-06" }
      );
      const dateIssues = issues.filter((i) => i.field === "renewalDate");
      expect(dateIssues).toHaveLength(0);
    });

    it("passes for 3-year term policy", () => {
      const issues = auditRecord(
        {
          ...baseValidRecord,
          startDate: "2025-01-05",
          renewalDate: "2028-01-04",
        },
        { currentDate: "2025-01-06" }
      );
      const dateIssues = issues.filter((i) => i.field === "renewalDate");
      expect(dateIssues).toHaveLength(0);
    });

    it("handles leap year correctly: start 2024-02-29, renewal 2025-02-28", () => {
      const issues = auditRecord(
        {
          ...baseValidRecord,
          startDate: "2024-02-29",
          renewalDate: "2025-02-28",
        },
        { currentDate: "2024-03-01" }
      );
      const dateIssues = issues.filter((i) => i.field === "renewalDate");
      expect(dateIssues).toHaveLength(0);
    });

    it("rejects non-existent calendar date like 2025-02-30", () => {
      const issues = auditRecord({
        ...baseValidRecord,
        startDate: "2025-02-30",
      });
      const issue = issues.find((i) => i.field === "startDate" && i.code === "DATE_INVALID");
      expect(issue).toBeDefined();
      expect(issue?.severity).toBe("error");
    });

    it("errors when renewal date is before or equal to start date", () => {
      const issues = auditRecord({
        ...baseValidRecord,
        startDate: "2026-01-05",
        renewalDate: "2025-01-05",
      });
      const issue = issues.find((i) => i.code === "RENEWAL_BEFORE_START");
      expect(issue).toBeDefined();
      expect(issue?.severity).toBe("error");
    });

    it("warns RENEWAL_GAP_UNUSUAL on unusual terms and suggests expected date", () => {
      const issues = auditRecord(
        {
          ...baseValidRecord,
          startDate: "2025-01-05",
          renewalDate: "2026-06-15",
        },
        { currentDate: "2025-01-06" }
      );
      const issue = issues.find((i) => i.code === "RENEWAL_GAP_UNUSUAL");
      expect(issue).toBeDefined();
      expect(issue?.severity).toBe("warning");
      expect(issue?.suggestion?.value).toBe("2026-01-04");
    });

    it("warns RENEWAL_IN_PAST when renewal date is in the past", () => {
      const issues = auditRecord(
        {
          ...baseValidRecord,
          startDate: "2024-01-05",
          renewalDate: "2025-01-04",
        },
        { currentDate: "2026-01-01" }
      );
      const pastIssue = issues.find((i) => i.code === "RENEWAL_IN_PAST");
      expect(pastIssue).toBeDefined();
      expect(pastIssue?.severity).toBe("warning");
    });
  });

  describe("Duplicate Active Vehicle guard", () => {
    it("blocks saving duplicate active vehicle for the same agent", () => {
      const ctx = {
        activeVehicles: [
          {
            vehicleNumber: "RJ14CA1234",
            clientName: "Sunil Kumar",
            clientId: "some-other-uuid",
          },
        ],
      };

      const issues = auditRecord(
        { ...baseValidRecord, clientId: "my-current-uuid", vehicleNumber: "RJ 14 CA 1234" },
        ctx
      );

      const dupIssue = issues.find((i) => i.code === "DUPLICATE_ACTIVE_VEHICLE");
      expect(dupIssue).toBeDefined();
      expect(dupIssue?.severity).toBe("error");
      expect(dupIssue?.message.hinglish).toContain("Sunil Kumar");
    });

    it("allows same active vehicle if it is the same policy record (same clientId)", () => {
      const ctx = {
        activeVehicles: [
          {
            vehicleNumber: "RJ14CA1234",
            clientName: "Rajesh Sharma",
            clientId: "my-current-uuid",
          },
        ],
      };

      const issues = auditRecord(
        { ...baseValidRecord, clientId: "my-current-uuid", vehicleNumber: "RJ14CA1234" },
        ctx
      );

      const dupIssue = issues.find((i) => i.code === "DUPLICATE_ACTIVE_VEHICLE");
      expect(dupIssue).toBeUndefined();
    });
  });

  describe("Low confidence warnings", () => {
    it("warns when field confidence is below threshold (< 0.7)", () => {
      const issues = auditRecord({
        ...baseValidRecord,
        confidence: {
          vehicleNumber: 0.5,
          clientName: 0.95,
        },
      });

      const confIssue = issues.find(
        (i) => i.code === "LOW_CONFIDENCE" && i.field === "vehicleNumber"
      );
      expect(confIssue).toBeDefined();
      expect(confIssue?.severity).toBe("warning");
    });
  });
});
