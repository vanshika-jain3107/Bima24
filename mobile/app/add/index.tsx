import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, Alert } from "react-native";
import { useRouter } from "expo-router";
import { useI18n } from "../../src/i18n/index.js";
import { BigButton } from "../../src/components/BigButton.js";
import { SeniorInput } from "../../src/components/SeniorInput.js";
import { addToOutbox } from "../../src/db/index.js";
import { flushOutbox } from "../../src/lib/sync.js";
import { generateUUID } from "../../src/lib/uuid.js";
import { policyInputSchema } from "../../src/lib/schemas/policy.js";

export default function AddPolicyScreen() {
  const { t } = useI18n();
  const router = useRouter();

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

  const handleSave = async () => {
    setErrors({});

    // Client-side validation against schema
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

      // 1. Save to local SQLite outbox first (Offline-first!)
      await addToOutbox(parsed.data.clientId, "policy_batch", payload);

      // 2. Try flushing outbox immediately
      const syncResult = await flushOutbox();

      if (syncResult.succeeded > 0) {
        Alert.alert("✅ " + t.saveSuccess, undefined, [
          { text: t.ok, onPress: () => router.replace("/") },
        ]);
      } else {
        // Saved locally, will sync when online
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

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.heading}>{t.addPolicyTitle}</Text>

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
          onPress={handleSave}
          loading={saving}
        />
      </View>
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
    marginBottom: 20,
  },
  buttonWrapper: {
    marginTop: 20,
    marginBottom: 40,
  },
});
