import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, Alert, ActivityIndicator } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useI18n } from "../../src/i18n/index.js";
import { SeniorInput } from "../../src/components/SeniorInput.js";
import { BigButton } from "../../src/components/BigButton.js";
import { apiFetch } from "../../src/lib/api.js";
import { Policy } from "../../src/lib/schemas/policy.js";
import { generateUUID } from "../../src/lib/uuid.js";

export default function PolicyDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useI18n();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [insurerName, setInsurerName] = useState("");
  const [policyType, setPolicyType] = useState("");
  const [startDate, setStartDate] = useState("");
  const [renewalDate, setRenewalDate] = useState("");
  const [notes, setNotes] = useState("");

  const { data: policiesData, isLoading } = useQuery<{ items: Policy[] }>({
    queryKey: ["policies"],
    queryFn: async () => apiFetch<{ items: Policy[] }>("/api/policies"),
  });

  const policy = policiesData?.items.find((p) => p.id === id);

  useEffect(() => {
    if (policy) {
      setClientName(policy.clientName);
      setClientPhone(policy.clientPhone || "");
      setVehicleNumber(policy.vehicleNumber || "");
      setInsurerName(policy.insurerName);
      setPolicyType(policy.policyType);
      setStartDate(policy.startDate);
      setRenewalDate(policy.renewalDate);
      setNotes(policy.notes || "");
    }
  }, [policy]);

  const updateMutation = useMutation({
    mutationFn: async () => {
      return apiFetch<Policy>(`/api/policies/${id}`, {
        method: "PATCH",
        body: JSON.stringify({
          clientName: clientName.trim(),
          clientPhone: clientPhone.trim() || null,
          vehicleNumber: vehicleNumber.trim() ? vehicleNumber.toUpperCase().replace(/\s+/g, "") : null,
          insurerName: insurerName.trim(),
          policyType: policyType.trim(),
          startDate: startDate.trim(),
          renewalDate: renewalDate.trim(),
          notes: notes.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["policies"] });
      queryClient.invalidateQueries({ queryKey: ["policies-due"] });
      Alert.alert("✅ " + t.saveSuccess, undefined, [
        { text: t.ok, onPress: () => router.back() },
      ]);
    },
    onError: (err: Error) => {
      Alert.alert("⚠️ " + t.error, err.message);
    },
  });

  const renewMutation = useMutation({
    mutationFn: async () => {
      // Advance renewal date by 1 year
      const [y, m, d] = renewalDate.split("-").map(Number);
      const nextRenewalYear = (y || 2026) + 1;
      const nextStartDate = renewalDate;
      const nextRenewalDate = `${nextRenewalYear}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

      return apiFetch<{ old: Policy; new: Policy }>(`/api/policies/${id}/renew`, {
        method: "POST",
        body: JSON.stringify({
          newStartDate: nextStartDate,
          newRenewalDate: nextRenewalDate,
          newClientId: generateUUID(),
        }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["policies"] });
      queryClient.invalidateQueries({ queryKey: ["policies-due"] });
      Alert.alert("🎉 Policy renewed!", "Old policy marked renewed; new policy active.", [
        { text: t.ok, onPress: () => router.back() },
      ]);
    },
    onError: (err: Error) => {
      Alert.alert("⚠️ " + t.error, err.message);
    },
  });

  if (isLoading || !policy) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#1D4ED8" />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.statusRow}>
        <Text style={styles.statusLabel}>Status:</Text>
        <View
          style={[
            styles.statusBadge,
            policy.status === "active" ? styles.badgeActive : styles.badgeRenewed,
          ]}
        >
          <Text
            style={[
              styles.statusBadgeText,
              policy.status === "active" ? styles.badgeTextActive : styles.badgeTextRenewed,
            ]}
          >
            {policy.status.toUpperCase()}
          </Text>
        </View>
      </View>

      <SeniorInput
        label={t.clientNameLabel}
        value={clientName}
        onChangeText={setClientName}
      />

      <SeniorInput
        label={t.clientPhoneLabel}
        value={clientPhone}
        onChangeText={setClientPhone}
        keyboardType="phone-pad"
        maxLength={10}
      />

      <SeniorInput
        label={t.vehicleNumberLabel}
        value={vehicleNumber}
        onChangeText={setVehicleNumber}
        autoCapitalize="characters"
      />

      <SeniorInput
        label={t.insurerNameLabel}
        value={insurerName}
        onChangeText={setInsurerName}
      />

      <SeniorInput
        label={t.policyTypeLabel}
        value={policyType}
        onChangeText={setPolicyType}
      />

      <SeniorInput
        label={t.startDateLabel}
        value={startDate}
        onChangeText={setStartDate}
      />

      <SeniorInput
        label={t.renewalDateLabel}
        value={renewalDate}
        onChangeText={setRenewalDate}
      />

      <SeniorInput
        label={t.notesLabel}
        value={notes}
        onChangeText={setNotes}
        multiline
        numberOfLines={3}
      />

      <View style={styles.buttonsContainer}>
        <BigButton
          title={updateMutation.isPending ? t.saving : t.btnSave}
          icon="💾"
          variant="primary"
          onPress={() => updateMutation.mutate()}
          loading={updateMutation.isPending}
        />

        {policy.status === "active" ? (
          <BigButton
            title={renewMutation.isPending ? t.saving : t.markRenewed}
            icon="🔄"
            variant="success"
            onPress={() => renewMutation.mutate()}
            loading={renewMutation.isPending}
          />
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    backgroundColor: "#F8FAFC",
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  statusLabel: {
    fontSize: 18,
    fontWeight: "700",
    color: "#475569",
    marginRight: 10,
  },
  statusBadge: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  badgeActive: {
    backgroundColor: "#DCFCE7",
  },
  badgeRenewed: {
    backgroundColor: "#E2E8F0",
  },
  statusBadgeText: {
    fontSize: 16,
    fontWeight: "800",
  },
  badgeTextActive: {
    color: "#166534",
  },
  badgeTextRenewed: {
    color: "#475569",
  },
  buttonsContainer: {
    marginTop: 20,
    marginBottom: 40,
    gap: 12,
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
});
