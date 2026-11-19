import * as Speech from "expo-speech";
import { log } from "./logger.js";
import { Language } from "../i18n/types.js";
import { Policy } from "./schemas/policy.js";

export function formatPlateForSpeech(plate: string | null | undefined): string {
  if (!plate) return "";
  return plate
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .split("")
    .join(" ");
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
  lang = "hinglish",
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
    const dateText = renewalDate || "तारीख उपलब्ध नहीं";

    let textToSpeak = "";
    if (lang === "hi") {
      textToSpeak = `${clientName}, गाड़ी नंबर ${speakablePlate}, रिन्यूअल तारीख ${dateText}। क्या यह जानकारी सुरक्षित करें?`;
    } else if (lang === "en") {
      textToSpeak = `${clientName}, vehicle number ${speakablePlate}, renewal date ${dateText}. Should I save this policy?`;
    } else {
      textToSpeak = `${clientName}, gaadi number ${speakablePlate}, renewal date ${dateText}. Kya ise save karein?`;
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
  lang = "hinglish",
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
    let textToSpeak = "";

    if (lang === "hi") {
      textToSpeak = `कल कुल ${count} पॉलिसी रिन्यू होनी हैं। `;
      policies.forEach((p, idx) => {
        const plate = formatPlateForSpeech(p.vehicleNumber);
        const plateText = plate ? `गाड़ी नंबर ${plate}, ` : "";
        textToSpeak += `पॉलिसी नंबर ${idx + 1}: ग्राहक ${p.clientName}, ${plateText}कंपनी ${p.insurerName}, प्रकार ${p.policyType}, रिन्यूअल तारीख ${p.renewalDate}। `;
      });
      textToSpeak += "सूची समाप्त हुई। ग्राहक को कॉल करने के लिए स्क्रीन पर बटन दबाएं।";
    } else if (lang === "en") {
      textToSpeak = `Tomorrow, a total of ${count} policies are due for renewal. `;
      policies.forEach((p, idx) => {
        const plate = formatPlateForSpeech(p.vehicleNumber);
        const plateText = plate ? `vehicle number ${plate}, ` : "";
        textToSpeak += `Policy number ${idx + 1}: Client ${p.clientName}, ${plateText}company ${p.insurerName}, type ${p.policyType}, renewal date ${p.renewalDate}. `;
      });
      textToSpeak += "End of list. Tap on screen to call any client.";
    } else {
      // hinglish
      textToSpeak = `Kal kul ${count} policy renew honi hain. `;
      policies.forEach((p, idx) => {
        const plate = formatPlateForSpeech(p.vehicleNumber);
        const plateText = plate ? `gaadi number ${plate}, ` : "";
        textToSpeak += `Policy number ${idx + 1}: Grahak ${p.clientName}, ${plateText}company ${p.insurerName}, type ${p.policyType}, renewal date ${p.renewalDate}. `;
      });
      textToSpeak += "List poori hui. Call karne ke liye screen par tap karein.";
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
