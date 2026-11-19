import ExcelJS from "exceljs";
import { Policy } from "../schemas/policy.js";
import { formatDisplayDate } from "../utils/dates.js";

export interface ExcelGenerationOptions {
  agentName?: string;
  targetDate: string;
}

/**
 * Generates an Excel workbook (.xlsx) containing all policies renewing on targetDate.
 * Formatted with frozen headers, alternating row colors, auto-fit columns,
 * and proper UTF-8 encoding supporting Hindi client names.
 */
export async function generateRenewalsExcel(
  policies: Policy[],
  targetDate: string,
  _agentName?: string
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Bima24";
  workbook.created = new Date();

  const sheetName = `Renewals_${targetDate}`.substring(0, 31);
  const worksheet = workbook.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 1, activeCell: "A2" }],
  });

  // Define columns
  worksheet.columns = [
    { header: "क्र. / S.No.", key: "sno", width: 10 },
    { header: "ग्राहक का नाम / Client Name", key: "clientName", width: 28 },
    { header: "मोबाइल / Phone", key: "clientPhone", width: 18 },
    { header: "गाड़ी नंबर / Vehicle No.", key: "vehicleNumber", width: 18 },
    { header: "बीमा कंपनी / Insurer", key: "insurerName", width: 26 },
    { header: "पॉलिसी प्रकार / Type", key: "policyType", width: 20 },
    { header: "रिन्यूअल तारीख / Due Date", key: "renewalDate", width: 18 },
    { header: "रेफरेंस / Reference / Notes", key: "notes", width: 30 },
  ];

  // Header row formatting
  const headerRow = worksheet.getRow(1);
  headerRow.height = 30;
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1D4ED8" }, // Bima24 blue
    };
    cell.font = {
      name: "Calibri",
      size: 11,
      bold: true,
      color: { argb: "FFFFFFFF" },
    };
    cell.alignment = {
      vertical: "middle",
      horizontal: "center",
      wrapText: true,
    };
    cell.border = {
      top: { style: "thin", color: { argb: "FF1E40AF" } },
      left: { style: "thin", color: { argb: "FF1E40AF" } },
      bottom: { style: "medium", color: { argb: "FF1E3A8A" } },
      right: { style: "thin", color: { argb: "FF1E40AF" } },
    };
  });

  // Enable auto-filter across columns A to H
  worksheet.autoFilter = {
    from: "A1",
    to: "H1",
  };

  // Sort policies alphabetically by client name (case-insensitive)
  const sortedPolicies = [...policies].sort((a, b) =>
    a.clientName.localeCompare(b.clientName, "hi-IN", { sensitivity: "base" })
  );

  // Add rows with zebra styling
  sortedPolicies.forEach((p, index) => {
    const isEven = index % 2 === 0;
    const rowBg = isEven ? "FFFFFFFF" : "FFF8FAFC";

    const notesSummary = [p.referenceName ? `Ref: ${p.referenceName}` : null, p.notes]
      .filter(Boolean)
      .join(" | ");

    const row = worksheet.addRow({
      sno: index + 1,
      clientName: p.clientName,
      clientPhone: p.clientPhone ? `+91 ${p.clientPhone}` : "-",
      vehicleNumber: p.vehicleNumber || "-",
      insurerName: p.insurerName,
      policyType: p.policyType,
      renewalDate: formatDisplayDate(p.renewalDate),
      notes: notesSummary || "-",
    });

    row.height = 24;

    row.eachCell((cell, colNumber) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: rowBg },
      };
      cell.font = {
        name: "Calibri",
        size: 11,
        color: { argb: "FF0F172A" },
      };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };

      // Alignment rules: center for numeric/date/code columns, left for names
      if (colNumber === 1 || colNumber === 3 || colNumber === 4 || colNumber === 7) {
        cell.alignment = { vertical: "middle", horizontal: "center" };
      } else {
        cell.alignment = { vertical: "middle", horizontal: "left" };
      }
    });
  });

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
