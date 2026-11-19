// server/src/auditor/rules.ts — the ONLY place for rule constants
export const RULES = {
  plate: /^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$/,
  bhPlate: /^[0-9]{2}BH[0-9]{4}[A-Z]{1,2}$/,
  phone: /^[6-9][0-9]{9}$/,
  allowedTermYears: [1, 3, 5] as const,
  termToleranceDays: 3, // renewal ≈ start + N years − 1 day, ±3 days
  lowConfidence: 0.7,
} as const;
