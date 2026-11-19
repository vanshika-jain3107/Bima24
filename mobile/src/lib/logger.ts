export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const cleaned = phone.replace(/\D/g, "");
  if (cleaned.length < 4) return "****";
  return `${cleaned.slice(0, 2)}******${cleaned.slice(-2)}`;
}

export function maskVehicle(vehicle: string | null | undefined): string {
  if (!vehicle) return "";
  const cleaned = vehicle.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (cleaned.length < 6) return "****";
  return `${cleaned.slice(0, 4)}****${cleaned.slice(-2)}`;
}

export function maskName(name: string | null | undefined): string {
  if (!name) return "";
  const parts = name.trim().split(/\s+/);
  return parts.map((p) => (p.length > 2 ? `${p[0]}***${p[p.length - 1]}` : `${p[0]}*`)).join(" ");
}

export const log = {
  info: (msg: string, meta?: Record<string, unknown>) => {
    if (__DEV__) {
      // In dev, log sanitized messages
      // eslint-disable-next-line no-console
      console.log(`[Bima24 INFO] ${msg}`, meta ? JSON.stringify(meta) : "");
    }
  },
  warn: (msg: string, meta?: Record<string, unknown>) => {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn(`[Bima24 WARN] ${msg}`, meta ? JSON.stringify(meta) : "");
    }
  },
  error: (msg: string, err?: unknown) => {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.error(`[Bima24 ERROR] ${msg}`, err);
    }
  },
};
