import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  ActivityIndicator,
  TouchableOpacity,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import {
  useAudioRecorder,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from "expo-audio";
import { useI18n } from "../../src/i18n/index";
import { BigButton } from "../../src/components/BigButton";
import { SeniorInput } from "../../src/components/SeniorInput";
import { addToOutbox, getDatabase } from "../../src/db/index";
import { flushOutbox } from "../../src/lib/sync";
import { generateUUID } from "../../src/lib/uuid";
import { policyInputSchema } from "../../src/lib/schemas/policy";
import { apiFetch, ApiError } from "../../src/lib/api";
import { supabase } from "../../src/lib/supabase";
import { env } from "../../src/config/env";
import { ExtractedRecord } from "../../src/lib/schemas/extract";
import { AuditIssue } from "../../src/lib/schemas/audit";
import { setReviewItemsFromExtraction } from "../../src/lib/reviewStore";
import { log } from "../../src/lib/logger";

async function readUriAsBase64(uri: string, filename?: string): Promise<string> {
  // 1. If it's a content:// URI from Android SAF, copy to sandbox cacheDirectory first
  if (uri.startsWith("content://")) {
    try {
      const ext = filename?.includes(".") ? filename.split(".").pop() : "bin";
      const tempTarget = `${FileSystem.cacheDirectory}picked_${Date.now()}.${ext}`;
      await FileSystem.copyAsync({
        from: uri,
        to: tempTarget,
      });
      const b64 = await FileSystem.readAsStringAsync(tempTarget, {
        encoding: FileSystem.EncodingType.Base64,
      });
      FileSystem.deleteAsync(tempTarget, { idempotent: true }).catch(() => {});
      return b64;
    } catch (copyErr) {
      log.warn("Sandbox copy for content URI failed, trying direct read", {
        error: String(copyErr),
        uri,
      });
    }
  }

  // 2. Direct read (for file:// URIs in cacheDirectory or standard files)
  try {
    return await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
  } catch (fsErr) {
    log.warn("Direct FileSystem.readAsStringAsync failed, trying sandbox copy", {
      error: String(fsErr),
      uri,
    });
  }

  // 3. Fallback: try copy to sandbox
  try {
    const ext = filename?.includes(".") ? filename.split(".").pop() : "bin";
    const tempTarget = `${FileSystem.cacheDirectory}picked_${Date.now()}.${ext}`;
    await FileSystem.copyAsync({
      from: uri,
      to: tempTarget,
    });
    const b64 = await FileSystem.readAsStringAsync(tempTarget, {
      encoding: FileSystem.EncodingType.Base64,
    });
    FileSystem.deleteAsync(tempTarget, { idempotent: true }).catch(() => {});
    return b64;
  } catch (copyErr) {
    log.warn("Sandbox copy failed", { error: String(copyErr), uri });
  }

  // 4. Fallback: blob reader
  try {
    const res = await fetch(uri);
    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = reader.result as string;
        resolve(str.includes(",") ? str.split(",")[1] : str);
      };
      reader.onerror = () => reject(new Error("FileReader could not decode file"));
      reader.readAsDataURL(blob);
    });
  } catch (err) {
    log.error("All base64 read attempts failed", { error: String(err), uri });
    throw new Error("Could not read document. Please select a different file or check permissions.");
  }
}

export default function AddPolicyScreen() {
  const { t, lang } = useI18n();
  const router = useRouter();

  const [mode, setMode] = useState<"choose" | "manual">("choose");
  const [extracting, setExtracting] = useState(false);

  // Audio recording states
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [showVoiceView, setShowVoiceView] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, []);

  // Manual Form States
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [insurerName, setInsurerName] = useState("");
  const [policyType, setPolicyType] = useState("Comprehensive");
  const [startDate, setStartDate] = useState("");
  const [renewalDate, setRenewalDate] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [referenceName, setReferenceName] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const handleUploadAndExtract = async (
    uri: string,
    mimeType: string,
    filename: string,
    source: "pdf" | "photo" | "notebook" | "voice"
  ) => {
    setExtracting(true);

    try {
      let finalUri = uri;
      let uploadMimeType = mimeType || "application/pdf";
      if (uploadMimeType === "image/jpg") uploadMimeType = "image/jpeg";

      // Compress images before upload (max 1600px long side, JPEG quality 0.7)
      if (
        uploadMimeType.startsWith("image/") ||
        filename.match(/\.(jpe?g|png|webp|heic)$/i)
      ) {
        try {
          const manipulated = await manipulateAsync(
            uri,
            [{ resize: { width: 1600 } }],
            { compress: 0.7, format: SaveFormat.JPEG }
          );
          finalUri = manipulated.uri;
          uploadMimeType = "image/jpeg";
        } catch (manipErr) {
          log.warn("Image manipulation skipped, using original uri", {
            error: String(manipErr),
          });
        }
      }

      const fileBase64 = await readUriAsBase64(finalUri, filename);

      log.info(`Sending ${filename} (${source}, mime=${uploadMimeType}) for extraction...`);

      const res = await apiFetch<{
        records: ExtractedRecord[];
        transcript?: string | null;
        audits: AuditIssue[][];
      }>("/api/extract", {
        method: "POST",
        body: JSON.stringify({
          fileBase64,
          mimeType: uploadMimeType,
          filename,
          source,
        }),
        timeoutMs: 60000,
      });

      if (res.records && res.records.length > 0) {
        setReviewItemsFromExtraction(
          res.records,
          res.audits || [],
          source,
          res.transcript
        );
        router.push("/add/review");
      } else {
        throw new Error("No policy records detected");
      }
    } catch (err: unknown) {
      log.error("Extraction error", err);

      // Save file path to local drafts table on failure so no work is lost
      try {
        const db = getDatabase();
        await db.runAsync(
          "INSERT INTO drafts (id, payload_json, created_at, updated_at) VALUES (?, ?, ?, ?)",
          [
            generateUUID(),
            JSON.stringify({ uri, filename, source }),
            new Date().toISOString(),
            new Date().toISOString(),
          ]
        );
      } catch {
        // ignore draft save error
      }

      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
          ? err.message
          : t.extractFailed;
      Alert.alert("⚠️ " + t.extractFailed, msg, [{ text: t.ok }]);
    } finally {
      setExtracting(false);
    }
  };

  const startVoiceRecording = async () => {
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          "माइक की अनुमति / Microphone Permission",
          t.micPermissionRequired,
          [{ text: t.ok }]
        );
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      setShowVoiceView(true);
      setRecordingSeconds(0);

      await recorder.prepareToRecordAsync();
      recorder.record();
      setIsRecording(true);

      timerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          if (prev >= 29) {
            stopVoiceRecording();
            return 30;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      log.error("Failed to start voice recording", err);
      Alert.alert("Error", "Could not start audio recording");
    }
  };

  const stopVoiceRecording = async () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setIsRecording(false);
    setShowVoiceView(false);

    try {
      await recorder.stop();
      // Brief delay to allow native audio buffer to flush to file
      await new Promise((resolve) => setTimeout(resolve, 250));
      const uri = recorder.uri;
      if (uri) {
        await handleUploadAndExtract(uri, "audio/m4a", "voice_note.m4a", "voice");
      }
    } catch (err) {
      log.error("Failed to stop voice recording", err);
    }
  };

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*"],
        copyToCacheDirectory: false,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const filename = asset.name || "policy.pdf";
        let mime = asset.mimeType || "";
        if (!mime || mime === "application/octet-stream") {
          mime = filename.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg";
        }
        if (mime === "image/jpg") mime = "image/jpeg";
        const source = mime.includes("pdf") ? "pdf" : "photo";
        await handleUploadAndExtract(asset.uri, mime, filename, source);
      }
    } catch (err) {
      log.error("Document picker error", err);
      Alert.alert(
        "दस्तावेज़ त्रुटि / Document Error",
        err instanceof Error ? err.message : String(err),
        [{ text: t.ok }]
      );
    }
  };

  const takePhoto = async (source: "photo" | "notebook") => {
    try {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission", "Camera permission is required to capture documents.");
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        allowsEditing: false,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const filename = asset.fileName || "capture.jpg";
        let mime = asset.mimeType || "image/jpeg";
        if (mime === "image/jpg") mime = "image/jpeg";
        await handleUploadAndExtract(
          asset.uri,
          mime,
          filename,
          source
        );
      }
    } catch (err) {
      log.error("Camera capture error", err);
    }
  };

  const pickGallery = async (source: "photo" | "notebook" = "photo") => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        Alert.alert("Permission", "Gallery permission is required to select photos.");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: false,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const filename =
          asset.fileName || (source === "notebook" ? "notebook.jpg" : "gallery.jpg");
        let mime = asset.mimeType || "image/jpeg";
        if (mime === "image/jpg") mime = "image/jpeg";
        await handleUploadAndExtract(
          asset.uri,
          mime,
          filename,
          source
        );
      }
    } catch (err) {
      log.error("Gallery pick error", err);
      Alert.alert(
        "Gallery Error",
        err instanceof Error ? err.message : String(err),
        [{ text: t.ok }]
      );
    }
  };

  const handleNotebookChoice = () => {
    Alert.alert(
      "📓 " + t.btnNotebookPhoto,
      lang === "hi"
        ? "रजिस्टर पेज की फोटो कैसे लेना चाहते हैं?"
        : lang === "hinglish"
        ? "Register page ki photo kaise lena chahte hain?"
        : "How do you want to select the notebook page?",
      [
        {
          text:
            lang === "hi"
              ? "📷 कैमरा से खींचें"
              : lang === "hinglish"
              ? "📷 Camera se Click Karein"
              : "📷 Take Photo",
          onPress: () => takePhoto("notebook"),
        },
        {
          text:
            lang === "hi"
              ? "🖼️ गैलरी से चुनें"
              : lang === "hinglish"
              ? "🖼️ Gallery se Select Karein"
              : "🖼️ Choose from Gallery",
          onPress: () => pickGallery("notebook"),
        },
        {
          text: t.cancel,
          style: "cancel",
        },
      ]
    );
  };

  const handlePolicyPhotoChoice = () => {
    Alert.alert(
      "📷 " + t.btnCameraPhoto,
      lang === "hi"
        ? "पॉलिसी की फोटो कैसे जोड़ना चाहते हैं?"
        : lang === "hinglish"
        ? "Policy ki photo kaise jodna chahte hain?"
        : "How do you want to select the policy photo?",
      [
        {
          text:
            lang === "hi"
              ? "📷 कैमरा से खींचें"
              : lang === "hinglish"
              ? "📷 Camera se Click Karein"
              : "📷 Take Photo",
          onPress: () => takePhoto("photo"),
        },
        {
          text:
            lang === "hi"
              ? "🖼️ गैलरी से चुनें"
              : lang === "hinglish"
              ? "🖼️ Gallery se Select Karein"
              : "🖼️ Choose from Gallery",
          onPress: () => pickGallery("photo"),
        },
        {
          text: t.cancel,
          style: "cancel",
        },
      ]
    );
  };

  const handleGalleryChoice = () => {
    Alert.alert(
      "🖼️ Gallery Photo",
      lang === "hi"
        ? "गैलरी से क्या चुनना चाहते हैं?"
        : lang === "hinglish"
        ? "Gallery se kya select karna chahte hain?"
        : "What are you uploading from Gallery?",
      [
        {
          text:
            lang === "hi"
              ? "📓 हाथ से लिखा रजिस्टर"
              : lang === "hinglish"
              ? "📓 Notebook / Register Page"
              : "📓 Notebook Register Page",
          onPress: () => pickGallery("notebook"),
        },
        {
          text:
            lang === "hi"
              ? "📄 प्रिंटेड पॉलिसी फोटो"
              : lang === "hinglish"
              ? "📄 Printed Policy Photo"
              : "📄 Single Policy Photo",
          onPress: () => pickGallery("photo"),
        },
        {
          text: t.cancel,
          style: "cancel",
        },
      ]
    );
  };

  const handleManualSave = async () => {
    setErrors({});

    const rawData = {
      clientId: generateUUID(),
      vehicleNumber: vehicleNumber.trim() ? vehicleNumber.toUpperCase().replace(/\s+/g, "") : null,
      insurerName: insurerName.trim(),
      policyType: policyType.trim(),
      startDate: startDate.trim(),
      renewalDate: renewalDate.trim(),
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim() ? clientPhone.replace(/\D/g, "") : null,
      referenceName: referenceName.trim() || null,
      source: "manual" as const,
      notes: notes.trim() || null,
    };

    const parsed = policyInputSchema.safeParse(rawData);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        const field = String(issue.path[0]);
        fieldErrors[field] = issue.message;
      });
      setErrors(fieldErrors);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        records: [parsed.data],
      };

      await addToOutbox(parsed.data.clientId, "policy_batch", payload);
      const syncResult = await flushOutbox();

      if (syncResult.succeeded > 0) {
        Alert.alert("✅ " + t.saveSuccess, undefined, [
          { text: t.ok, onPress: () => router.replace("/") },
        ]);
      } else {
        Alert.alert("📱 " + t.savedOffline, undefined, [
          { text: t.ok, onPress: () => router.replace("/") },
        ]);
      }
    } catch {
      Alert.alert("📱 " + t.savedOffline, undefined, [
        { text: t.ok, onPress: () => router.replace("/") },
      ]);
    } finally {
      setSaving(false);
    }
  };

  if (extracting) {
    return (
      <View style={styles.loadingOverlay}>
        <ActivityIndicator size="large" color="#1D4ED8" />
        <Text style={styles.loadingTitle}>🤖 AI Data Extraction</Text>
        <Text style={styles.loadingSubtitle}>{t.extractingDocument}</Text>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.heading}>{t.addPolicyTitle}</Text>

      {/* Voice Recording Modal / View */}
      {showVoiceView ? (
        <View style={styles.voiceCard}>
          <Text style={styles.voiceTitle}>🎙️ {t.recordingTitle}</Text>
          <Text style={styles.voiceTimer}>{recordingSeconds} / 30 s</Text>
          <View style={styles.timerBarBackground}>
            <View
              style={[
                styles.timerBarFill,
                { width: `${(recordingSeconds / 30) * 100}%` },
              ]}
            />
          </View>
          <Text style={styles.voiceHint}>{t.recordingHint}</Text>

          <View style={styles.voiceActions}>
            <BigButton
              title={t.stopRecording}
              icon="⏹️"
              variant="danger"
              onPress={stopVoiceRecording}
            />
          </View>
        </View>
      ) : null}

      {mode === "choose" ? (
        <View style={styles.captureMethods}>
          <Text style={styles.sectionSubtitle}>{t.chooseInputMethod}</Text>

          {/* Option 1: Voice Entry (30s) */}
          <BigButton
            title={t.btnVoiceEntry}
            subtitle="Speak client name, vehicle no, dates aloud"
            icon="🎤"
            variant="success"
            onPress={startVoiceRecording}
          />

          {/* Option 2: PDF Document */}
          <BigButton
            title={t.btnScanDocument}
            subtitle="Auto-extract all policy fields"
            icon="📄"
            variant="primary"
            onPress={pickDocument}
          />

          {/* Option 3: Camera / Gallery Photo of Policy */}
          <BigButton
            title={t.btnCameraPhoto}
            subtitle={lang === "hi" ? "कैमरा या गैलरी से फोटो जोड़ें" : "Camera ya Gallery se photo jodein"}
            icon="📷"
            variant="primary"
            onPress={handlePolicyPhotoChoice}
          />

          {/* Option 4: Handwritten Notebook (Camera / Gallery) */}
          <BigButton
            title={t.btnNotebookPhoto}
            subtitle={
              lang === "hi"
                ? "कैमरा से खींचें या गैलरी से चुनें"
                : "Camera se click ya Gallery se select karein"
            }
            icon="📓"
            variant="secondary"
            onPress={handleNotebookChoice}
          />

          {/* Option 5: Gallery Photo */}
          <BigButton
            title="🖼️ Gallery Photo"
            subtitle={lang === "hi" ? "गैलरी से कोई भी फोटो चुनें" : "Pick any photo from phone gallery"}
            variant="outline"
            onPress={handleGalleryChoice}
          />

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>या / OR</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Option 6: Manual Form */}
          <BigButton
            title={t.btnManualEntry}
            icon="✍️"
            variant="outline"
            onPress={() => setMode("manual")}
          />
        </View>
      ) : (
        <View>
          <TouchableOpacity
            style={styles.backToOptions}
            onPress={() => setMode("choose")}
          >
            <Text style={styles.backToOptionsText}>← {t.chooseInputMethod}</Text>
          </TouchableOpacity>

          <SeniorInput
            label={t.clientNameLabel}
            value={clientName}
            onChangeText={setClientName}
            placeholder="उदा. राजेश शर्मा / Rajesh Sharma"
            error={errors.clientName}
          />

          <SeniorInput
            label={t.clientPhoneLabel}
            value={clientPhone}
            onChangeText={setClientPhone}
            placeholder="10 digits (उदा. 9829012345)"
            keyboardType="phone-pad"
            maxLength={10}
            error={errors.clientPhone}
          />

          <SeniorInput
            label={t.vehicleNumberLabel}
            value={vehicleNumber}
            onChangeText={setVehicleNumber}
            placeholder={t.vehicleNumberPlaceholder}
            autoCapitalize="characters"
            error={errors.vehicleNumber}
          />

          <SeniorInput
            label={t.insurerNameLabel}
            value={insurerName}
            onChangeText={setInsurerName}
            placeholder="उदा. ICICI Lombard, New India, HDFC ERGO"
            error={errors.insurerName}
          />

          <SeniorInput
            label={t.policyTypeLabel}
            value={policyType}
            onChangeText={setPolicyType}
            placeholder="Comprehensive / Third Party / Health"
            error={errors.policyType}
          />

          <SeniorInput
            label={t.startDateLabel}
            value={startDate}
            onChangeText={setStartDate}
            placeholder="YYYY-MM-DD (उदा. 2026-01-05)"
            error={errors.startDate}
          />

          <SeniorInput
            label={t.renewalDateLabel}
            value={renewalDate}
            onChangeText={setRenewalDate}
            placeholder="YYYY-MM-DD (उदा. 2027-01-04)"
            error={errors.renewalDate}
          />

          <SeniorInput
            label={t.referenceNameLabel}
            value={referenceName}
            onChangeText={setReferenceName}
            placeholder="Optional (उदा. मोहन जी)"
            error={errors.referenceName}
          />

          <SeniorInput
            label={t.notesLabel}
            value={notes}
            onChangeText={setNotes}
            placeholder="Optional notes"
            multiline
            numberOfLines={3}
            error={errors.notes}
          />

          <View style={styles.buttonWrapper}>
            <BigButton
              title={saving ? t.saving : t.btnSave}
              icon="💾"
              variant="primary"
              onPress={handleManualSave}
              loading={saving}
            />
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    backgroundColor: "#F8FAFC",
  },
  heading: {
    fontSize: 26,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: 8,
  },
  sectionSubtitle: {
    fontSize: 18,
    color: "#64748B",
    fontWeight: "600",
    marginBottom: 16,
  },
  captureMethods: {
    marginTop: 8,
    gap: 10,
    marginBottom: 30,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginVertical: 14,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: "#CBD5E1",
  },
  dividerText: {
    marginHorizontal: 12,
    fontSize: 16,
    fontWeight: "700",
    color: "#64748B",
  },
  backToOptions: {
    marginBottom: 16,
    paddingVertical: 8,
  },
  backToOptionsText: {
    fontSize: 17,
    color: "#1D4ED8",
    fontWeight: "700",
  },
  buttonWrapper: {
    marginTop: 20,
    marginBottom: 40,
  },
  loadingOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    backgroundColor: "#F8FAFC",
  },
  loadingTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: "#1D4ED8",
    marginTop: 20,
  },
  loadingSubtitle: {
    fontSize: 18,
    color: "#475569",
    marginTop: 8,
    textAlign: "center",
  },
  voiceCard: {
    backgroundColor: "#EFF6FF",
    borderWidth: 2,
    borderColor: "#3B82F6",
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    alignItems: "center",
  },
  voiceTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#1E3A8A",
    marginBottom: 8,
  },
  voiceTimer: {
    fontSize: 32,
    fontWeight: "900",
    color: "#DC2626",
    marginVertical: 6,
  },
  timerBarBackground: {
    width: "100%",
    height: 8,
    backgroundColor: "#DBEAFE",
    borderRadius: 4,
    overflow: "hidden",
    marginVertical: 10,
  },
  timerBarFill: {
    height: "100%",
    backgroundColor: "#DC2626",
  },
  voiceHint: {
    fontSize: 15,
    color: "#475569",
    textAlign: "center",
    marginVertical: 10,
    fontStyle: "italic",
  },
  voiceActions: {
    width: "100%",
    marginTop: 10,
  },
});
