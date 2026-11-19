import { describe, it, expect, vi, beforeEach } from "vitest";
import ExcelJS from "exceljs";
import { generateRenewalsExcel } from "../services/excel.js";
import { formatIndianPhoneNumber, whatsappService } from "../services/whatsapp.js";
import { runDailyReport } from "./dailyReport.js";
import { supabaseAdmin } from "../services/supabase.js";
import { Policy } from "../schemas/policy.js";

const samplePolicies: Policy[] = [
  {
    id: "p-1",
    agentId: "agent-123",
    clientId: "c-1",
    vehicleNumber: "RJ14CA1234",
    insurerName: "ICICI Lombard",
    policyType: "Comprehensive",
    startDate: "2025-01-05",
    renewalDate: "2026-01-04",
    clientName: "Vijay Kumar",
    clientPhone: "9829012345",
    referenceName: "Ramesh Sharma",
    status: "active",
    source: "manual",
    auditFlags: [],
    notes: "VIP Client",
    createdAt: "2025-01-05T00:00:00Z",
    updatedAt: "2025-01-05T00:00:00Z",
  },
  {
    id: "p-2",
    agentId: "agent-123",
    clientId: "c-2",
    vehicleNumber: "DL01AB9999",
    insurerName: "HDFC ERGO",
    policyType: "Third Party",
    startDate: "2025-01-05",
    renewalDate: "2026-01-04",
    clientName: "राजेश शर्मा", // Hindi UTF-8 client name
    clientPhone: "9876543210",
    referenceName: null,
    status: "active",
    source: "pdf",
    auditFlags: [],
    notes: null,
    createdAt: "2025-01-05T00:00:00Z",
    updatedAt: "2025-01-05T00:00:00Z",
  },
];

describe("Excel Generator (excel.ts)", () => {
  it("generates a valid .xlsx buffer with frozen headers and correct columns", async () => {
    const buffer = await generateRenewalsExcel(samplePolicies, "2026-01-04", "Ramesh ji");
    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.length).toBeGreaterThan(1000);

    // Verify workbook contents
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);

    const worksheet = workbook.getWorksheet("Renewals_2026-01-04");
    expect(worksheet).toBeDefined();

    // Check frozen header view
    const views = worksheet?.views;
    expect(views).toBeDefined();
    expect(views?.[0]?.state).toBe("frozen");
    expect(views?.[0]?.ySplit).toBe(1);

    // Check header values
    const headerRow = worksheet?.getRow(1);
    expect(headerRow?.getCell(1).value).toContain("S.No.");
    expect(headerRow?.getCell(2).value).toContain("Client Name");
    expect(headerRow?.getCell(4).value).toContain("Vehicle No.");
    expect(headerRow?.getCell(7).value).toContain("Due Date");

    // Check data rows count (2 policies)
    expect(worksheet?.rowCount).toBe(3); // 1 header + 2 policies

    // Check Hindi UTF-8 client name preservation
    const cellValues = [
      worksheet?.getRow(2).getCell(2).value,
      worksheet?.getRow(3).getCell(2).value,
    ];
    expect(cellValues).toContain("राजेश शर्मा");
    expect(cellValues).toContain("Vijay Kumar");

    // Check date formatting (DD-MM-YYYY)
    const dateValues = [
      worksheet?.getRow(2).getCell(7).value,
      worksheet?.getRow(3).getCell(7).value,
    ];
    expect(dateValues).toContain("04-01-2026");
  });
});

describe("WhatsApp Service (whatsapp.ts)", () => {
  it("formats Indian phone numbers correctly", () => {
    expect(formatIndianPhoneNumber("9829012345")).toBe("919829012345");
    expect(formatIndianPhoneNumber("+91 98290-12345")).toBe("919829012345");
    expect(formatIndianPhoneNumber("919829012345")).toBe("919829012345");
    expect(formatIndianPhoneNumber("+91 (98290) 12345")).toBe("919829012345");
  });

  it("handles simulated media upload and template dispatch in dev/test mode", async () => {
    const testBuffer = Buffer.from("dummy excel content");
    const mediaId = await whatsappService.uploadMedia(testBuffer, "Renewals_2026-01-04.xlsx");
    expect(mediaId).toBeDefined();
    expect(mediaId.startsWith("mock_media_")).toBe(true);

    const result = await whatsappService.sendDailyReportWithExcel({
      recipientPhone: "9829012345",
      agentName: "Ramesh ji",
      policyCount: 2,
      targetDate: "2026-01-04",
      excelBuffer: testBuffer,
    });

    expect(result.messageId).toBeDefined();
    expect(result.simulated).toBe(true);
  });
});

describe("Daily Report Job Runner (dailyReport.ts)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("handles empty agent profiles gracefully", async () => {
    vi.spyOn(supabaseAdmin, "from").mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: [], error: null }),
    } as any);

    const summary = await runDailyReport("2026-01-04");
    expect(summary.totalAgents).toBe(0);
    expect(summary.sent).toBe(0);
    expect(summary.skipped).toBe(0);
    expect(summary.failed).toBe(0);
  });

  it("skips agents that already have sent or skipped_empty report_log (idempotency)", async () => {
    const mockProfile = {
      agent_id: "agent-1",
      display_name: "Agent One",
      whatsapp_number: "9829012345",
      language: "hinglish",
      alert_time: "09:00",
    };

    let fromCallCount = 0;
    vi.spyOn(supabaseAdmin, "from").mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: vi.fn().mockResolvedValue({ data: [mockProfile], error: null }),
        } as any;
      }
      if (table === "report_log") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({
                  data: { id: "log-1", status: "sent" },
                  error: null,
                }),
              }),
            }),
          }),
        } as any;
      }
      return {} as any;
    });

    const summary = await runDailyReport("2026-01-04");
    expect(summary.totalAgents).toBe(1);
    expect(summary.skipped).toBe(1);
    expect(summary.sent).toBe(0);
  });

  it("marks skipped_empty when agent has 0 policies due tomorrow", async () => {
    const mockProfile = {
      agent_id: "agent-1",
      display_name: "Agent One",
      whatsapp_number: "9829012345",
      language: "hinglish",
      alert_time: "09:00",
    };

    const upsertSpy = vi.fn().mockResolvedValue({ data: null, error: null });

    vi.spyOn(supabaseAdmin, "from").mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: vi.fn().mockResolvedValue({ data: [mockProfile], error: null }),
        } as any;
      }
      if (table === "report_log") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          }),
          upsert: upsertSpy,
        } as any;
      }
      if (table === "policies") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ data: [], error: null }),
              }),
            }),
          }),
        } as any;
      }
      return {} as any;
    });

    const summary = await runDailyReport("2026-01-04");
    expect(summary.totalAgents).toBe(1);
    expect(summary.skipped).toBe(1);
    expect(summary.sent).toBe(0);
    expect(upsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        agent_id: "agent-1",
        report_date: "2026-01-04",
        policy_count: 0,
        status: "skipped_empty",
      }),
      expect.anything()
    );
  });

  it("generates excel and dispatches WhatsApp report when policies are due", async () => {
    const mockProfile = {
      agent_id: "agent-1",
      display_name: "Agent One",
      whatsapp_number: "9829012345",
      language: "hinglish",
      alert_time: "09:00",
    };

    const upsertSpy = vi.fn().mockResolvedValue({ data: null, error: null });

    vi.spyOn(supabaseAdmin, "from").mockImplementation((table: string) => {
      if (table === "profiles") {
        return {
          select: vi.fn().mockResolvedValue({ data: [mockProfile], error: null }),
        } as any;
      }
      if (table === "report_log") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
              }),
            }),
          }),
          upsert: upsertSpy,
        } as any;
      }
      if (table === "policies") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ data: samplePolicies, error: null }),
              }),
            }),
          }),
        } as any;
      }
      return {} as any;
    });

    const summary = await runDailyReport("2026-01-04");
    expect(summary.totalAgents).toBe(1);
    expect(summary.sent).toBe(1);
    expect(summary.failed).toBe(0);
    expect(upsertSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        agent_id: "agent-1",
        report_date: "2026-01-04",
        policy_count: 2,
        status: "sent",
      }),
      expect.anything()
    );
  });
});
