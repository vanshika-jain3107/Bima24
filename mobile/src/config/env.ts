import { z } from "zod";

const mobileEnvSchema = z.object({
  EXPO_PUBLIC_SUPABASE_URL: z.string().url().default("https://placeholder.supabase.co"),
  EXPO_PUBLIC_SUPABASE_ANON_KEY: z.string().default("placeholder-anon-key"),
  EXPO_PUBLIC_API_BASE_URL: z.string().url().default("http://10.0.2.2:8080"),
});

export const env = mobileEnvSchema.parse({
  EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
  EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  EXPO_PUBLIC_API_BASE_URL: process.env.EXPO_PUBLIC_API_BASE_URL,
});
