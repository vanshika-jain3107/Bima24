import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";
import { extractResponseSchema, ExtractResponse } from "../schemas/extract.js";
import { GEMINI_EXTRACT_SCHEMA } from "./extractSchema.js";
import { PDF_POLICY_PROMPT, NOTEBOOK_PROMPT, VOICE_PROMPT } from "./prompts/index.js";
import { logger } from "../utils/logger.js";
import { AppError } from "../middleware/errors.js";

let aiClient: GoogleGenAI | null = null;

function getAIClient(): GoogleGenAI {
  if (!aiClient) {
    if (!env.GEMINI_API_KEY) {
      throw new AppError({
        code: "GEMINI_NOT_CONFIGURED",
        statusCode: 503,
        message: "Gemini API key is not configured on the server",
      });
    }
    aiClient = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
  }
  return aiClient;
}

export interface ExtractInput {
  buffer: Buffer;
  mimeType: string;
  source: "pdf" | "photo" | "notebook" | "voice";
}

export async function extractPolicyData(input: ExtractInput): Promise<ExtractResponse> {
  const client = getAIClient();
  let mimeType = input.mimeType;
  if (mimeType === "audio/x-m4a") mimeType = "audio/m4a";
  if (mimeType === "audio/3gp" || mimeType === "audio/3gpp") mimeType = "audio/mp4";

  const systemPrompt =
    input.source === "voice"
      ? VOICE_PROMPT
      : input.source === "notebook"
      ? NOTEBOOK_PROMPT
      : PDF_POLICY_PROMPT;
  const base64Data = input.buffer.toString("base64");

  const modelName = env.GEMINI_MODEL;

  let attempt = 0;
  let lastErrorDetails: string | null = null;
  let currentModel = modelName;

  while (attempt < 2) {
    attempt++;
    try {
      const promptInstruction = lastErrorDetails
        ? `Your previous JSON failed schema validation: ${lastErrorDetails}. Please correct the output and return strictly valid JSON matching the schema.`
        : "Extract all policy information accurately according to the system instructions.";

      const response = await client.models.generateContent({
        model: currentModel,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Data,
                },
              },
              {
                text: promptInstruction,
              },
            ],
          },
        ],
        config: {
          systemInstruction: systemPrompt,
          responseMimeType: "application/json",
          responseSchema: GEMINI_EXTRACT_SCHEMA,
          temperature: 0.1, // low temperature for precise factual extraction
        },
      });

      const responseText = response.text;
      if (!responseText) {
        throw new Error("Empty response from Gemini API");
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(responseText);
      } catch (jsonErr) {
        throw new Error(`Invalid JSON syntax returned by model: ${(jsonErr as Error).message}`);
      }

      // Re-validate strictly with Zod schema
      const zodValidation = extractResponseSchema.safeParse(parsedJson);
      if (!zodValidation.success) {
        lastErrorDetails = zodValidation.error.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join(", ");
        logger.warn(
          `Gemini extraction attempt ${attempt} failed Zod validation: ${lastErrorDetails}`
        );
        if (attempt < 2) {
          continue; // retry once with correction prompt
        }
        throw new AppError({
          code: "EXTRACTION_FAILED",
          statusCode: 422,
          message: "Document extraction failed schema validation after retry",
          details: zodValidation.error.issues,
        });
      }

      return zodValidation.data;
    } catch (err: unknown) {
      if (err instanceof AppError) {
        throw err;
      }

      logger.error({ err }, `Error during Gemini extraction attempt ${attempt}`);

      if (attempt < 2) {
        lastErrorDetails = (err as Error).message;
        currentModel = "gemini-3.1-flash-lite";
        continue;
      }

      throw new AppError({
        code: "EXTRACTION_FAILED",
        statusCode: 422,
        message: "Failed to extract data from the document. Please verify the document is clear.",
        details: (err as Error).message,
      });
    }
  }

  throw new AppError({
    code: "EXTRACTION_FAILED",
    statusCode: 422,
    message: "Extraction failed after multiple attempts",
  });
}
