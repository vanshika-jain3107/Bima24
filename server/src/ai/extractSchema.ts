import { Type } from "@google/genai";

export const GEMINI_EXTRACT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    records: {
      type: Type.ARRAY,
      description: "List of extracted policy records from the document or notebook.",
      items: {
        type: Type.OBJECT,
        properties: {
          vehicleNumber: { type: Type.STRING, nullable: true },
          insurerName: { type: Type.STRING, nullable: true },
          policyType: { type: Type.STRING, nullable: true },
          startDate: { type: Type.STRING, nullable: true, description: "YYYY-MM-DD" },
          renewalDate: { type: Type.STRING, nullable: true, description: "YYYY-MM-DD" },
          clientName: { type: Type.STRING, nullable: true },
          clientPhone: { type: Type.STRING, nullable: true },
          referenceName: { type: Type.STRING, nullable: true },
          confidence: {
            type: Type.OBJECT,
            properties: {
              vehicleNumber: { type: Type.NUMBER },
              insurerName: { type: Type.NUMBER },
              startDate: { type: Type.NUMBER },
              renewalDate: { type: Type.NUMBER },
              clientName: { type: Type.NUMBER },
              clientPhone: { type: Type.NUMBER },
            },
            required: [
              "vehicleNumber",
              "insurerName",
              "startDate",
              "renewalDate",
              "clientName",
              "clientPhone",
            ],
          },
          rawText: { type: Type.STRING, nullable: true },
        },
        required: [
          "vehicleNumber",
          "insurerName",
          "policyType",
          "startDate",
          "renewalDate",
          "clientName",
          "clientPhone",
          "confidence",
          "rawText",
        ],
      },
    },
    transcript: { type: Type.STRING, nullable: true },
    documentNotes: { type: Type.STRING, nullable: true },
  },
  required: ["records"],
};
