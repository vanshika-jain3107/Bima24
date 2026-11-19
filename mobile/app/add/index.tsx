import React, { useState } from "react";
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
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { useI18n } from "../../src/i18n/index.js";
import { BigButton } from "../../src/components/BigButton.js";
import { SeniorInput } from "../../src/components/SeniorInput.js";
import { addToOutbox, getDatabase } from "../../src/db/index.js";
import { flushOutbox } from "../../src/lib/sync.js";
import { generateUUID } from "../../src/lib/uuid.js";
import { policyInputSchema } from "../../src/lib/schemas/policy.js";
import { apiFetch, ApiError } from "../../src/lib/api.js";
import { ExtractedRecord } from "../../src/lib/schemas/extract.js";
import { AuditIssue } from "../../src/lib/schemas/audit.js";
import { setReviewItemsFromExtraction } from "../../src/lib/reviewStore.js";
import { log } from "../../src/lib/logger.js";

export default function AddPolicyScreen() {
  const { t } = useI18n();
  const router = useRouter();

  const [mode, setMode] = useState<"choose" | "manual">("choose");
  const [extracting, setExtracting] = useState(false);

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
    source: "pdf" | "photo" | "notebook"
  ) => {
    setExtracting(true);

    try {
      let finalUri = uri;

      // Compress images before upload (max 1600px long side, JPEG quality 0.7)
      if (mimeType.startsWith("image/")) {
        const manipulated = await manipulateAsync(
          uri,
          [{ resize: { width: 1600 } }],
          { compress: 0.7, format: SaveFormat.JPEG }
        );
        finalUri = manipulated.uri;
      }

      const formData = new FormData();
      formData.append("source", source);
      // @ts-expect-error React Native custom FormData file object
      formData.append("file", {
        uri: Platform.OS === "android" ? finalUri : finalUri.replace("file://", ""),
        name: filename,
        type: mimeType,
      });

      log.info(`Uploading ${filename} (${source}) for extraction...`);

      const res = await apiFetch<{
        records: ExtractedRecord[];
        audits: AuditIssue[][];
      }>("/api/extract", {
        method: "POST",
        body: formData,
        timeoutMs: 60000, // 60s timeout for OCR extraction
      });

      if (res.records && res.records.length > 0) {
        setReviewItemsFromExtraction(res.records, res.audits || []);
        router.push("/add/review");
      } else {
        throw new Error("No policy records detected in document");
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

      const msg = err instanceof ApiError ? err.message : t.extractFailed;
      Alert.alert("⚠️ " + t.extractFailed, msg, [{ text: t.ok }]);
    } finally {
      setExtracting(false);
    }
  };

  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["application/pdf", "image/*"],
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const mime = asset.mimeType || "application/pdf";
        const source = mime.includes("pdf") ? "pdf" : "photo";
        await handleUploadAndExtract(asset.uri, mime, asset.name || "policy.pdf", source);
      }
    } catch (err) {
      log.error("Document picker error", err);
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
        await handleUploadAndExtract(
          asset.uri,
          asset.mimeType || "image/jpeg",
          "capture.jpg",
          source
        );
      }
    } catch (err) {
      log.error("Camera capture error", err);
    }
  };

  const pickGallery = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: false,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        await handleUploadAndExtract(
          asset.uri,
          asset.mimeType || "image/jpeg",
          "gallery.jpg",
          "photo"
        );
      }
    } catch (err) {
      log.error("Gallery pick error", err);
    }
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

      {mode === "choose" ? (
        <View style={styles.captureMethods}>
          <Text style={styles.sectionSubtitle}>{t.chooseInputMethod}</Text>

          {/* Option 1: PDF Document */}
          <BigButton
            title={t.btnScanDocument}
            subtitle="Auto-extract all policy fields"
            icon="📄"
            variant="primary"
            onPress={pickDocument}
          />

          {/* Option 2: Camera Photo of Policy */}
          <BigButton
            title={t.btnCameraPhoto}
            subtitle="Printed policy schedule photo"
            icon="📷"
            variant="primary"
            onPress={() => takePhoto("photo")}
          />

          {/* Option 3: Handwritten Notebook Photo */}
          <BigButton
            title={t.btnNotebookPhoto}
            subtitle="Extract all rows from notebook register"
            icon="📓"
            variant="secondary"
            onPress={() => takePhoto("notebook")}
          />

          {/* Option 4: Gallery Photo */}
          <BigButton
            title="🖼️ Gallery Photo"
            subtitle="Pick existing photo from phone"
            variant="outline"
            onPress={pickGallery}
          />

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>या / OR</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Option 5: Manual Form */}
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
});
