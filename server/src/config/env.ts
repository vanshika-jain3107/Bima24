import { z } from "zod";

// Load .env automatically if present (Node 20.12+ / 22+ built-in)
try {
  process.loadEnvFile(".env");
} catch {
  // Fall back to existing process.env (e.g. test or container runtime)
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(8080),
  TZ: z.string().default("Asia/Kolkata"),

  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),

  GEMINI_API_KEY: z.string().default(""),
  GEMINI_MODEL: z.string().default("gemini-3-flash-preview"),

  WHATSAPP_TOKEN: z.string().default(""),
  WHATSAPP_PHONE_NUMBER_ID: z.string().default(""),
  WHATSAPP_TEMPLATE_NAME: z.string().default("daily_renewal_report"),
  WHATSAPP_TEMPLATE_LANG: z.string().default("en"),

  CRON_SECRET: z.string().min(1),
  DAILY_REPORT_HOUR_IST: z.coerce.number().default(9),
  MAX_UPLOAD_MB: z.coerce.number().default(10),
});

export type Env = z.infer<typeof envSchema>;

let parsedEnv: Env;

try {
  if (process.env.NODE_ENV === "test") {
    parsedEnv = envSchema.parse({
      NODE_ENV: "test",
      PORT: 8080,
      TZ: "Asia/Kolkata",
      SUPABASE_URL: process.env.SUPABASE_URL || "https://test.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || "test-service-role-key",
      CRON_SECRET: process.env.CRON_SECRET || "test-cron-secret",
      ...process.env,
    });
  } else {
    parsedEnv = envSchema.parse(process.env);
  }
} catch (error) {
  if (error instanceof z.ZodError) {
    const missing = error.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join(", ");
    console.error(`Invalid or missing environment variables: ${missing}`);
  } else {
    console.error("Unknown error parsing environment variables:", error);
  }
  process.exit(1);
}

export const env = parsedEnv;
