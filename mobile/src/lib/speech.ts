import * as Speech from "expo-speech";
import { log } from "./logger.js";
import { Language } from "../i18n/types.js";

export function formatPlateForSpeech(plate: string | null | undefined): string {
  if (!plate) return "";
  return plate
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .split("")
    .join(" ");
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

export async function stopSpeech(): Promise<void> {
  try {
    await Speech.stop();
  } catch {
    // ignore
  }
}
