import { z } from "zod";
import Constants from "expo-constants";

function resolveApiBaseUrl(): string {
  // 1. Explicit env variable if valid and not pointing to android emulator/localhost
  const rawEnv = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (
    rawEnv &&
    !rawEnv.includes("10.0.2.2") &&
    !rawEnv.includes("localhost") &&
    !rawEnv.includes("127.0.0.1")
  ) {
    return rawEnv;
  }

  // 2. Automatically derive from Expo Metro bundler hostUri (e.g. "192.168.200.212:8081" -> "http://192.168.200.212:8080")
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { manifest2?: { extra?: { expoClient?: { hostUri?: string } } } })
      ?.manifest2?.extra?.expoClient?.hostUri;

  if (hostUri) {
    const ip = hostUri.split(":")[0];
    if (ip && ip !== "localhost" && ip !== "127.0.0.1") {
      return `http://${ip}:8080`;
    }
  }

  // 3. Fallback to computer's current LAN IP
  return rawEnv || "http://192.168.200.212:8080";
}

const mobileEnvSchema = z.object({
  EXPO_PUBLIC_SUPABASE_URL: z.string().url().default("https://nrnlmroxedgtmzpyluxu.supabase.co"),
  EXPO_PUBLIC_SUPABASE_ANON_KEY: z.string().default(
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ybmxtcm94ZWRndG16cHlsdXh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwOTE0NDUsImV4cCI6MjExMDY2NzQ0NX0.ji9WQMc5QTm0Skc0uxVdRu-z3aNdG-qJRbLnaG04jvE"
  ),
  EXPO_PUBLIC_API_BASE_URL: z.string().url(),
});

export const env = mobileEnvSchema.parse({
  EXPO_PUBLIC_SUPABASE_URL:
    process.env.EXPO_PUBLIC_SUPABASE_URL || "https://nrnlmroxedgtmzpyluxu.supabase.co",
  EXPO_PUBLIC_SUPABASE_ANON_KEY:
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ybmxtcm94ZWRndG16cHlsdXh1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwOTE0NDUsImV4cCI6MjExMDY2NzQ0NX0.ji9WQMc5QTm0Skc0uxVdRu-z3aNdG-qJRbLnaG04jvE",
  EXPO_PUBLIC_API_BASE_URL: resolveApiBaseUrl(),
});
