import { z } from "zod";

const CURRENT_ACTIVE_TUNNEL = "https://organisations-zshops-lake-moon.trycloudflare.com";

const mobileEnvSchema = z.object({
  EXPO_PUBLIC_SUPABASE_URL: z.string().url().default("https://nrnlmroxedgtmzpyluxu.supabase.co"),
  EXPO_PUBLIC_SUPABASE_ANON_KEY: z.string().default(
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ybmxtcm94ZWRndG16cHlsdXh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwOTE0NDUsImV4cCI6MjExMDY2NzQ0NX0.ji9WQMc5QTm0Skc0uxVdRu-z3aNdG-qJRbLnaG04jvE"
  ),
  EXPO_PUBLIC_API_BASE_URL: z.string().url(),
});

function getApiUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (
    envUrl &&
    !envUrl.includes("axis-subjects-measured-brothers") &&
    !envUrl.includes("10.0.2.2") &&
    !envUrl.includes("localhost")
  ) {
    return envUrl;
  }
  return CURRENT_ACTIVE_TUNNEL;
}

export const env = mobileEnvSchema.parse({
  EXPO_PUBLIC_SUPABASE_URL:
    process.env.EXPO_PUBLIC_SUPABASE_URL || "https://nrnlmroxedgtmzpyluxu.supabase.co",
  EXPO_PUBLIC_SUPABASE_ANON_KEY:
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ybmxtcm94ZWRndG16cHlsdXh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwOTE0NDUsImV4cCI6MjExMDY2NzQ0NX0.ji9WQMc5QTm0Skc0uxVdRu-z3aNdG-qJRbLnaG04jvE",
  EXPO_PUBLIC_API_BASE_URL: getApiUrl(),
});
