import { addYears, subDays, format, differenceInDays } from "date-fns";
import { RULES } from "./rules.js";
import { AuditIssue } from "../schemas/audit.js";
import { normalizePlate, normalizePhone, normalizeName } from "../utils/normalize.js";
import { parseISODate, getTodayIST } from "../utils/dates.js";

export interface ActiveVehicleRecord {
  vehicleNumber: string;
  clientName: string;
  clientId?: string;
  policyId?: string;
}

export interface AuditContext {
  activeVehicles?: ActiveVehicleRecord[];
  currentDate?: string;
}

export interface AuditableRecord {
  clientId?: string;
  vehicleNumber?: string | null;
  insurerName?: string | null;
  policyType?: string | null;
  startDate?: string | null;
  renewalDate?: string | null;
  clientName?: string | null;
  clientPhone?: string | null;
  referenceName?: string | null;
  source?: string;
  notes?: string | null;
  confidence?: Record<string, number>;
}

// Attempt to suggest plate fixes for common OCR character/digit substitutions
function attemptPlateFix(raw: string): string | null {
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length < 8 || clean.length > 11) return null;

  // Expected format: 2 letters, 1-2 digits, 0-3 letters, 4 digits
  const charMapToDigit: Record<string, string> = { O: "0", I: "1", Z: "2", S: "5", B: "8", G: "6" };
  const digitMapToChar: Record<string, string> = { "0": "O", "1": "I", "2": "Z", "5": "S", "8": "B", "6": "G" };

  const chars = clean.split("");

  // Fix first 2 positions (must be letters)
  for (let i = 0; i < 2; i++) {
    if (chars[i] && digitMapToChar[chars[i]]) {
      chars[i] = digitMapToChar[chars[i]];
    }
  }

  // Fix last 4 positions (must be digits)
  const len = chars.length;
  for (let i = len - 4; i < len; i++) {
    if (chars[i] && charMapToDigit[chars[i]]) {
      chars[i] = charMapToDigit[chars[i]];
    }
  }

  const candidate = chars.join("");
  if (RULES.plate.test(candidate) || RULES.bhPlate.test(candidate)) {
    return candidate !== clean ? candidate : null;
  }
  return null;
}

const NON_MOTOR_TYPES = new Set([
  "health",
  "life",
  "term",
  "fire",
  "marine",
  "travel",
  "personal accident",
  "mediclaim",
  "stock",
  "factory",
  "machine",
  "machinery",
  "shop",
  "godown",
  "plant",
  "office",
  "burglary",
  "engineering",
  "wc",
  "general",
  "other",
]);

export function auditRecord(record: AuditableRecord, ctx?: AuditContext): AuditIssue[] {
  const issues: AuditIssue[] = [];

  const rawPlate = record.vehicleNumber;
  const rawPhone = record.clientPhone;
  const rawName = record.clientName;
  const rawInsurer = record.insurerName;
  const rawStart = record.startDate;
  const rawRenewal = record.renewalDate;
  const policyType = (record.policyType || "").trim().toLowerCase();
  // It is a motor policy if it's explicitly not in NON_MOTOR_TYPES AND (vehicleNumber is provided OR policyType mentions vehicle)
  const isExplicitNonMotor =
    NON_MOTOR_TYPES.has(policyType) ||
    Array.from(NON_MOTOR_TYPES).some((type) => policyType.includes(type));
  const isMotor = !isExplicitNonMotor && (Boolean(rawPlate && rawPlate.trim().length > 0) || policyType.includes("motor") || policyType.includes("two") || policyType.includes("four") || policyType.includes("car") || policyType.includes("tp") || policyType.includes("comprehensive"));

  // 1. Client Name check
  const normalizedName = rawName ? normalizeName(rawName) : "";
  if (!normalizedName || normalizedName.length < 2) {
    issues.push({
      code: "REQUIRED_MISSING",
      severity: "error",
      field: "clientName",
      message: {
        hi: "ग्राहक का नाम दर्ज करना आवश्यक है।",
        hinglish: "Client ka naam zaroori hai.",
        en: "Client name is required.",
      },
      suggestion: null,
    });
  }

  // 2. Insurer Name check
  if (!rawInsurer || rawInsurer.trim().length < 2) {
    issues.push({
      code: "REQUIRED_MISSING",
      severity: "error",
      field: "insurerName",
      message: {
        hi: "कंपनी का नाम दर्ज करना आवश्यक है।",
        hinglish: "Company ka naam zaroori hai.",
        en: "Insurer name is required.",
      },
      suggestion: null,
    });
  }

  // 3. Vehicle Plate check
  const normalizedPlate = normalizePlate(rawPlate);
  if (!normalizedPlate) {
    if (isMotor) {
      issues.push({
        code: "REQUIRED_MISSING",
        severity: "error",
        field: "vehicleNumber",
        message: {
          hi: "गाड़ी नंबर आवश्यक है।",
          hinglish: "Gaadi number zaroori hai.",
          en: "Vehicle number is required.",
        },
        suggestion: null,
      });
    }
  } else {
    const isValidStandard = RULES.plate.test(normalizedPlate);
    const isValidBh = RULES.bhPlate.test(normalizedPlate);

    if (!isValidStandard && !isValidBh) {
      const suggested = attemptPlateFix(normalizedPlate);
      issues.push({
        code: "PLATE_INVALID",
        severity: "error",
        field: "vehicleNumber",
        message: {
          hi: `गाड़ी नंबर अमान्य लग रहा है (${normalizedPlate})।`,
          hinglish: `Registration number galat lag raha hai (${normalizedPlate}).`,
          en: `Invalid vehicle registration number (${normalizedPlate}).`,
        },
        suggestion: suggested ? { field: "vehicleNumber", value: suggested } : null,
      });
    } else {
      // Duplicate Active Vehicle check
      if (ctx?.activeVehicles && ctx.activeVehicles.length > 0) {
        const match = ctx.activeVehicles.find(
          (av) =>
            normalizePlate(av.vehicleNumber) === normalizedPlate &&
            (!record.clientId || av.clientId !== record.clientId)
        );
        if (match) {
          issues.push({
            code: "DUPLICATE_ACTIVE_VEHICLE",
            severity: "error",
            field: "vehicleNumber",
            message: {
              hi: `गाड़ी ${normalizedPlate} की पहले से सक्रिय पॉलिसी है (${match.clientName})।`,
              hinglish: `Gaadi number ${normalizedPlate} ki pehle se active policy hai (${match.clientName}).`,
              en: `Active policy already exists for vehicle ${normalizedPlate} (${match.clientName}).`,
            },
            suggestion: { field: "vehicleNumber", value: normalizedPlate },
          });
        }
      }
    }
  }

  // 4. Client Phone check
  const normalizedPhone = normalizePhone(rawPhone);
  if (!normalizedPhone) {
    issues.push({
      code: "REQUIRED_MISSING",
      severity: "warning",
      field: "clientPhone",
      message: {
        hi: "ग्राहक का मोबाइल नंबर नहीं लिखा है।",
        hinglish: "Client ka phone number missing hai.",
        en: "Client phone number is missing.",
      },
      suggestion: null,
    });
  } else if (!RULES.phone.test(normalizedPhone)) {
    issues.push({
      code: "PHONE_INVALID",
      severity: "error",
      field: "clientPhone",
      message: {
        hi: `मोबाइल नंबर अमान्य है (${rawPhone})। 10 अंक (6-9 से शुरू) होने चाहिए।`,
        hinglish: `Mobile number galat hai (${rawPhone}). 10 digits hone chahiye.`,
        en: `Invalid phone number (${rawPhone}). Must be 10 digits starting with 6-9.`,
      },
      suggestion: null,
    });
  }

  // 5. Date checks
  const parsedStart = rawStart ? parseISODate(rawStart) : null;
  const parsedRenewal = rawRenewal ? parseISODate(rawRenewal) : null;

  if (!rawStart) {
    issues.push({
      code: "REQUIRED_MISSING",
      severity: "error",
      field: "startDate",
      message: {
        hi: "शुरुआती तारीख आवश्यक है।",
        hinglish: "Start date zaroori hai.",
        en: "Start date is required.",
      },
      suggestion: null,
    });
  } else if (!parsedStart) {
    issues.push({
      code: "DATE_INVALID",
      severity: "error",
      field: "startDate",
      message: {
        hi: `शुरुआती तारीख सही कैलेंडर तारीख नहीं है (${rawStart})।`,
        hinglish: `Start date sahi calendar date nahi hai (${rawStart}).`,
        en: `Start date is not a valid calendar date (${rawStart}).`,
      },
      suggestion: null,
    });
  }

  if (!rawRenewal) {
    issues.push({
      code: "REQUIRED_MISSING",
      severity: "error",
      field: "renewalDate",
      message: {
        hi: "रिन्यूअल तारीख आवश्यक है।",
        hinglish: "Renewal date zaroori hai.",
        en: "Renewal date is required.",
      },
      suggestion: null,
    });
  } else if (!parsedRenewal) {
    issues.push({
      code: "DATE_INVALID",
      severity: "error",
      field: "renewalDate",
      message: {
        hi: `रिन्यूअल तारीख सही कैलेंडर तारीख नहीं है (${rawRenewal})।`,
        hinglish: `Renewal date sahi calendar date nahi hai (${rawRenewal}).`,
        en: `Renewal date is not a valid calendar date (${rawRenewal}).`,
      },
      suggestion: null,
    });
  }

  // Cross-date checks when both are valid calendar dates
  if (parsedStart && parsedRenewal && rawStart && rawRenewal) {
    if (parsedRenewal.getTime() <= parsedStart.getTime()) {
      issues.push({
        code: "RENEWAL_BEFORE_START",
        severity: "error",
        field: "renewalDate",
        message: {
          hi: "रिन्यूअल तारीख शुरुआती तारीख के बाद होनी चाहिए।",
          hinglish: "Renewal date start date ke baad honi chahiye.",
          en: "Renewal date must be after start date.",
        },
        suggestion: null,
      });
    } else {
      // Check if renewal is in past
      const today = ctx?.currentDate || getTodayIST();
      const parsedToday = parseISODate(today);
      if (parsedToday && parsedRenewal.getTime() < parsedToday.getTime()) {
        issues.push({
          code: "RENEWAL_IN_PAST",
          severity: "warning",
          field: "renewalDate",
          message: {
            hi: "रिन्यूअल तारीख बीत चुकी है।",
            hinglish: "Renewal date beeti hui lag rahi hai.",
            en: "Renewal date is in the past.",
          },
          suggestion: null,
        });
      }

      // Term tolerance check: 1, 3, or 5 years
      // Standard: start + N years - 1 day, OR start + N years exactly
      let matchesAnyTerm = false;
      let nearestCandidate: string | null = null;
      let minDiff = Infinity;

      for (const years of RULES.allowedTermYears) {
        const added = addYears(parsedStart, years);
        const minusOne = subDays(added, 1);

        const candStandard = minusOne; // standard expected renewal date
        const candExactYear = added; // some insurers print exact same date

        const diffStandard = Math.abs(differenceInDays(parsedRenewal, candStandard));
        const diffExactYear = Math.abs(differenceInDays(parsedRenewal, candExactYear));

        if (diffStandard <= RULES.termToleranceDays || diffExactYear <= RULES.termToleranceDays) {
          matchesAnyTerm = true;
          break;
        }

        // Suggestions prioritize standard expected date (addYears - 1 day)
        if (diffStandard < minDiff) {
          minDiff = diffStandard;
          nearestCandidate = format(candStandard, "yyyy-MM-dd");
        }
      }

      if (!matchesAnyTerm && nearestCandidate) {
        issues.push({
          code: "RENEWAL_GAP_UNUSUAL",
          severity: "warning",
          field: "renewalDate",
          message: {
            hi: `रिन्यूअल तारीख शुरुआती तारीख से 1/3/5 साल नहीं है। क्या ${nearestCandidate} सही है?`,
            hinglish: `Renewal date start date se 1/3/5 saal baad nahi hai. Kya ${nearestCandidate} sahi hai?`,
            en: `Unusual policy duration. Did you mean ${nearestCandidate}?`,
          },
          suggestion: {
            field: "renewalDate",
            value: nearestCandidate,
          },
        });
      }
    }
  }

  // 6. Confidence checks (from OCR/voice)
  if (record.confidence) {
    for (const [field, conf] of Object.entries(record.confidence)) {
      if (typeof conf === "number" && conf < RULES.lowConfidence) {
        issues.push({
          code: "LOW_CONFIDENCE",
          severity: "warning",
          field,
          message: {
            hi: `${field} साफ़ नहीं पढ़ा जा सका, कृपया जांच लें।`,
            hinglish: `${field} saaf nahi padh paye, please check karein.`,
            en: `Low confidence reading ${field}, please verify.`,
          },
          suggestion: null,
        });
      }
    }
  }

  return issues;
}
