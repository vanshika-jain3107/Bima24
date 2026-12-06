import * as Speech from "expo-speech";
import { log } from "./logger";
import { Language } from "../i18n/types";
import { Policy } from "./schemas/policy";

const MONTHS_HI = [
  "",
  "जनवरी",
  "फ़रवरी",
  "मार्च",
  "अप्रैल",
  "मई",
  "जून",
  "जुलाई",
  "अगस्त",
  "सितंबर",
  "अक्टूबर",
  "नवंबर",
  "दिसंबर",
];

const MONTHS_EN = [
  "",
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function formatPlateForSpeech(plate: string | null | undefined): string {
  if (!plate) return "";
  const clean = plate.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const match = clean.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/);
  if (match) {
    const [, state, rto, series, num] = match;
    return [
      state.split("").join(" "),
      rto.split("").join(" "),
      series ? series.split("").join(" ") : "",
      num.split("").join(" "),
    ]
      .filter(Boolean)
      .join(", ");
  }
  return clean.split("").join(" ");
}

export function formatDateForSpeech(
  isoDate: string | null | undefined,
  lang: Language = "hi"
): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate || "";
  }
  const [, month, day] = isoDate.split("-").map(Number);
  const monthName = lang === "hi" ? MONTHS_HI[month] : MONTHS_EN[month];
  return monthName ? `${day} ${monthName}` : isoDate;
}

function getTodayISTLocal(): string {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export async function checkHindiVoiceAvailable(): Promise<boolean> {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    return voices.some(
      (v) =>
        v.language &&
        (v.language.toLowerCase().startsWith("hi") ||
          v.language.toLowerCase().includes("hin"))
    );
  } catch (err) {
    log.warn("Failed to check available voices", { err });
    return false;
  }
}

export async function speakReadback({
  clientName,
  vehicleNumber,
  renewalDate,
  lang = "hi",
  onDone,
}: {
  clientName: string;
  vehicleNumber?: string | null;
  renewalDate?: string | null;
  lang?: Language;
  onDone?: () => void;
}): Promise<void> {
  try {
    await Speech.stop();

    const speakablePlate = formatPlateForSpeech(vehicleNumber);
    const dateText = renewalDate
      ? formatDateForSpeech(renewalDate, lang)
      : lang === "hi"
      ? "तारीख उपलब्ध नहीं"
      : "date not available";

    const plateSegmentHi = speakablePlate ? `गाड़ी नंबर ${speakablePlate}, ` : "";
    const plateSegmentEn = speakablePlate ? `vehicle number ${speakablePlate}, ` : "";

    let textToSpeak = "";
    if (lang === "hi") {
      textToSpeak = `${clientName}, ${plateSegmentHi}रिन्यूअल तारीख ${dateText}। क्या यह जानकारी सुरक्षित करें?`;
    } else {
      textToSpeak = `${clientName}, ${plateSegmentEn}renewal date ${dateText}. Should I save this policy?`;
    }

    const voiceLang = lang === "en" ? "en-IN" : "hi-IN";

    Speech.speak(textToSpeak, {
      language: voiceLang,
      pitch: 1.0,
      rate: 0.9,
      onDone,
      onError: (err) => {
        log.warn("TTS error, falling back to default voice", { err });
        Speech.speak(textToSpeak, { onDone });
      },
    });
  } catch (err) {
    log.error("Failed to speak readback", err);
  }
}

export async function speakDueRenewalsList({
  policies,
  lang = "hi",
  onDone,
}: {
  policies: Policy[];
  lang?: Language;
  onDone?: () => void;
}): Promise<void> {
  try {
    await Speech.stop();
    if (!policies.length) {
      if (onDone) onDone();
      return;
    }

    const count = policies.length;
    const todayIST = getTodayISTLocal();
    let textToSpeak = "";

    if (lang === "hi") {
      textToSpeak = `अगले 24 घंटे में कुल ${count} पॉलिसी रिन्यू होनी हैं। `;
      policies.forEach((p, idx) => {
        const plate = formatPlateForSpeech(p.vehicleNumber);
        const plateText = plate ? `गाड़ी नंबर ${plate}, ` : "";
        const spokenDate = formatDateForSpeech(p.renewalDate, "hi");
        const whenText = p.renewalDate === todayIST ? `आज ${spokenDate}` : `कल ${spokenDate}`;
        textToSpeak += `पॉलिसी नंबर ${idx + 1}: ग्राहक ${p.clientName}, ${plateText}कंपनी ${p.insurerName}, ${p.policyType}, रिन्यूअल ${whenText}। `;
      });
      textToSpeak += "सूची समाप्त हुई। ग्राहक को कॉल या व्हाट्सएप करने के लिए स्क्रीन पर बटन दबाएं।";
    } else {
      textToSpeak = `In the next 24 hours, ${count} ${count === 1 ? "policy is" : "policies are"} due for renewal. `;
      policies.forEach((p, idx) => {
        const plate = formatPlateForSpeech(p.vehicleNumber);
        const plateText = plate ? `vehicle number ${plate}, ` : "";
        const spokenDate = formatDateForSpeech(p.renewalDate, "en");
        const whenText = p.renewalDate === todayIST ? `today, ${spokenDate}` : `tomorrow, ${spokenDate}`;
        textToSpeak += `Policy number ${idx + 1}: Client ${p.clientName}, ${plateText}company ${p.insurerName}, ${p.policyType}, due ${whenText}. `;
      });
      textToSpeak += "End of list. Tap on screen to call or WhatsApp any client.";
    }

    const voiceLang = lang === "en" ? "en-IN" : "hi-IN";

    Speech.speak(textToSpeak, {
      language: voiceLang,
      pitch: 1.0,
      rate: 0.88,
      onDone,
      onError: (err) => {
        log.warn("TTS error in speakDueRenewalsList, falling back to default voice", { err });
        Speech.speak(textToSpeak, { onDone });
      },
    });
  } catch (err) {
    log.error("Failed to speak due renewals list", err);
  }
}

export async function speakTestNotification({
  lang = "hi",
  onDone,
}: {
  lang?: Language;
  onDone?: () => void;
}): Promise<void> {
  try {
    await Speech.stop();

    let textToSpeak = "";
    if (lang === "hi") {
      textToSpeak =
        "बीमा24 टेस्ट अलार्म सफल रहा! जब भी अगले 24 घंटे में कोई पॉलिसी रिन्यू होने वाली होगी, तो मैं आपको इसी तरह बोलकर याद दिलाऊंगा।";
    } else {
      textToSpeak =
        "Bima24 test alarm is working! Whenever a policy is due for renewal in the next 24 hours, I will remind you aloud just like this.";
    }

    const voiceLang = lang === "en" ? "en-IN" : "hi-IN";
    Speech.speak(textToSpeak, {
      language: voiceLang,
      pitch: 1.0,
      rate: 0.9,
      onDone,
      onError: () => {
        Speech.speak(textToSpeak, { onDone });
      },
    });
  } catch (err) {
    log.error("Failed to speak test notification", err);
    if (onDone) onDone();
  }
}

export async function isSpeaking(): Promise<boolean> {
  try {
    return await Speech.isSpeakingAsync();
  } catch {
    return false;
  }
}

export async function stopSpeech(): Promise<void> {
  try {
    await Speech.stop();
  } catch {
    // ignore
  }
}
