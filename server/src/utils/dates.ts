import { format, addYears, subDays } from "date-fns";
import { toZonedTime } from "date-fns-tz";

export const IST_TIMEZONE = "Asia/Kolkata";

export function getTodayIST(): string {
  const now = new Date();
  const zoned = toZonedTime(now, IST_TIMEZONE);
  return format(zoned, "yyyy-MM-dd");
}

export function getTomorrowIST(): string {
  const now = new Date();
  const zoned = toZonedTime(now, IST_TIMEZONE);
  const tomorrow = new Date(zoned.getTime() + 24 * 60 * 60 * 1000);
  return format(tomorrow, "yyyy-MM-dd");
}

export function parseISODate(dateStr: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

export function calculateExpectedRenewal(startDateStr: string, years: number): string | null {
  const dt = parseISODate(startDateStr);
  if (!dt) return null;
  const added = addYears(dt, years);
  const minusOneDay = subDays(added, 1);
  return format(minusOneDay, "yyyy-MM-dd");
}

export function formatDisplayDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "";
  const [y, m, d] = isoDate.split("-");
  return `${d}-${m}-${y}`;
}
