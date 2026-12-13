import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Modal,
  Pressable,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useI18n } from "../src/i18n/index";
import { apiFetch } from "../src/lib/api";
import { Policy } from "../src/lib/schemas/policy";
import {
  speakDueRenewalsList,
  speakTestNotification,
  stopSpeech,
  checkHindiVoiceAvailable,
} from "../src/lib/speech";
import {
  snoozeRenewalAlarm,
  syncAllRenewalAlarms,
  testAlarmIn10Seconds,
} from "../src/lib/alarms";

type CustomDueRange = "week" | "10days" | "15days" | "1month" | "2months" | "3months";

export default function DueScreen() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const { speak, test } = useLocalSearchParams<{ speak?: string; test?: string }>();

  const [activeMode, setActiveMode] = useState<"tomorrow" | "custom">("tomorrow");
  const [customRange, setCustomRange] = useState<CustomDueRange>("week");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [isSpeakingState, setIsSpeakingState] = useState(false);
  const [hindiVoiceAvailable, setHindiVoiceAvailable] = useState<boolean | null>(null);
  const [dismissVoiceWarning, setDismissVoiceWarning] = useState(false);
  const [testingAlarm, setTestingAlarm] = useState(false);
  const hasSpokenRef = useRef(false);

  const rangeOptions: Array<{ key: CustomDueRange; label: string }> = [
    { key: "week", label: t.range1Week },
    { key: "10days", label: t.range10Days },
    { key: "15days", label: t.range15Days },
    { key: "1month", label: t.range1Month },
    { key: "2months", label: t.range2Months },
    { key: "3months", label: t.range3Months },
  ];

  const selectedRangeLabel =
    rangeOptions.find((opt) => opt.key === customRange)?.label || t.range1Week;
  const effectiveRange = activeMode === "tomorrow" ? "tomorrow" : customRange;

  const { data, isLoading, error, refetch, isRefetching } = useQuery<{ items: Policy[]; date: string }>({
    queryKey: ["policies-due", effectiveRange],
    queryFn: async () => {
      const res = await apiFetch<{ items: Policy[]; date: string }>(
        `/api/policies/due?range=${effectiveRange}`
      );
      // Sync all upcoming 24h alarms in the background
      syncAllRenewalAlarms(false).catch(() => {});
      return res;
    },
  });

  const policies = data?.items || [];

  // Check Hindi voice availability on mount
  useEffect(() => {
    checkHindiVoiceAvailable().then((available) => {
      setHindiVoiceAvailable(available);
    });
  }, []);

  // Stop speech on unmount
  useEffect(() => {
    return () => {
      stopSpeech().catch(() => {});
    };
  }, []);

  // Auto-speak if navigated with ?speak=true once policies are loaded
  useEffect(() => {
    if (isLoading || hasSpokenRef.current) return;
    if (speak === "true" && policies.length > 0) {
      hasSpokenRef.current = true;
      handleStartSpeaking();
    } else if (speak === "true" && test === "true" && policies.length === 0) {
      hasSpokenRef.current = true;
      setIsSpeakingState(true);
      speakTestNotification({
        lang,
        onDone: () => setIsSpeakingState(false),
      });
    }
  }, [speak, test, isLoading, policies]);

  const handleStartSpeaking = () => {
    if (policies.length === 0) return;
    setIsSpeakingState(true);
    speakDueRenewalsList({
      policies,
      lang: lang,
      onDone: () => {
        setIsSpeakingState(false);
      },
    });
  };

  const handleStopSpeaking = () => {
    stopSpeech().catch(() => {});
    setIsSpeakingState(false);
  };

  const handleSnooze = async () => {
    await stopSpeech();
    setIsSpeakingState(false);
    const count = policies.length;
    await snoozeRenewalAlarm(count);
    Alert.alert(t.appName, t.snoozeSuccess, [{ text: t.ok }]);
  };

  const handleCall = (phone: string | null) => {
    if (phone) {
      Linking.openURL(`tel:${phone}`);
    }
  };

  const handleWhatsApp = (item: Policy) => {
    if (!item.clientPhone) return;
    const cleanPhone = item.clientPhone.replace(/\D/g, "");
    const targetPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const assetLabel = item.vehicleNumber || item.policyType || "Insurance";
    const msg =
      lang === "hi"
        ? `नमस्ते ${item.clientName} जी, आपकी ${assetLabel} (${item.insurerName}) पॉलिसी का रिन्यूअल ${item.renewalDate} को है। कृपया समय पर रिन्यू करवाएं। - Bima24`
        : `Hello ${item.clientName}, your ${assetLabel} (${item.insurerName}) policy is due for renewal on ${item.renewalDate}. Please renew it on time. - Bima24`;
    Linking.openURL(`https://wa.me/${targetPhone}?text=${encodeURIComponent(msg)}`);
  };

  const handleTestVoiceAlarm = async () => {
    setTestingAlarm(true);
    const ok = await testAlarmIn10Seconds();
    setTestingAlarm(false);
    if (ok) {
      Alert.alert(t.appName, t.testAlarmScheduled, [{ text: t.ok }]);
    } else {
      Alert.alert(t.appName, t.error, [{ text: t.ok }]);
    }
  };

  return (
    <View style={styles.container}>
      {/* Tabs: Tomorrow (24h) vs Upcoming Duration Dropdown */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, activeMode === "tomorrow" && styles.tabActive]}
          onPress={() => {
            handleStopSpeaking();
            setActiveMode("tomorrow");
          }}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabText, activeMode === "tomorrow" && styles.tabTextActive]}>
            {t.tabTomorrow} (24h)
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, activeMode === "custom" && styles.tabActive]}
          onPress={() => {
            handleStopSpeaking();
            setActiveMode("custom");
            setDropdownOpen(true);
          }}
          activeOpacity={0.8}
        >
          <Text
            style={[styles.tabText, activeMode === "custom" && styles.tabTextActive]}
            numberOfLines={1}
          >
            {selectedRangeLabel} ▼
          </Text>
        </TouchableOpacity>
      </View>

      {/* Duration Dropdown Modal */}
      <Modal
        visible={dropdownOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDropdownOpen(false)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setDropdownOpen(false)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>{t.selectDuration}</Text>
            {rangeOptions.map((opt) => {
              const selected = opt.key === customRange;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.modalOption, selected && styles.modalOptionActive]}
                  onPress={() => {
                    handleStopSpeaking();
                    setCustomRange(opt.key);
                    setActiveMode("custom");
                    setDropdownOpen(false);
                  }}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modalOptionText, selected && styles.modalOptionTextActive]}>
                    {opt.label}
                  </Text>
                  {selected ? <Text style={styles.modalCheck}>✓</Text> : null}
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={styles.modalCancelBtn}
              onPress={() => setDropdownOpen(false)}
              activeOpacity={0.8}
            >
              <Text style={styles.modalCancelText}>{t.cancel}</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Hindi Voice Warning if Missing */}
      {hindiVoiceAvailable === false && !dismissVoiceWarning && (
        <View style={styles.voiceWarningCard}>
          <View style={styles.voiceWarningHeader}>
            <Text style={styles.voiceWarningTitle}>{t.hindiVoiceWarning}</Text>
            <TouchableOpacity onPress={() => setDismissVoiceWarning(true)}>
              <Text style={styles.dismissBtn}>✕</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.voiceWarningDesc}>{t.hindiVoiceGuide}</Text>
        </View>
      )}

      {/* Audio & Alarm Control Bar */}
      {policies.length > 0 && (
        <View style={styles.controlBar}>
          {isSpeakingState ? (
            <TouchableOpacity
              style={styles.stopButton}
              onPress={handleStopSpeaking}
              activeOpacity={0.8}
            >
              <Text style={styles.stopButtonText}>{t.stopSpeaking}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.speakButton}
              onPress={handleStartSpeaking}
              activeOpacity={0.8}
            >
              <Text style={styles.speakButtonText}>{t.speakAloud}</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.snoozeButton}
            onPress={handleSnooze}
            activeOpacity={0.8}
          >
            <Text style={styles.snoozeButtonText}>{t.snoozeOneHour}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.batteryButton}
            onPress={() => router.push("/battery-guide")}
            activeOpacity={0.8}
          >
            <Text style={styles.batteryButtonText}>Settings</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Due list */}
      {isLoading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color="#1D4ED8" />
          <Text style={styles.loadingText}>{t.loading}</Text>
        </View>
      ) : error ? (
        <View style={styles.centerContainer}>
          <Text style={styles.errorText}>{t.error}</Text>
          <TouchableOpacity onPress={() => refetch()} style={styles.retryButton}>
            <Text style={styles.retryText}>{t.tryAgain}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={policies}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => {
                refetch();
              }}
            />
          }
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyText}>{t.noDuePolicies}</Text>
              <TouchableOpacity
                style={styles.testVoiceBtn}
                onPress={handleTestVoiceAlarm}
                disabled={testingAlarm}
                activeOpacity={0.8}
              >
                <Text style={styles.testVoiceBtnText}>{t.testAlarm10s}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.emptyBatteryGuideBtn}
                onPress={() => router.push("/battery-guide")}
                activeOpacity={0.8}
              >
                <Text style={styles.emptyBatteryGuideText}>{t.btnBatteryGuide}</Text>
              </TouchableOpacity>
            </View>
          }
          renderItem={({ item, index }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <View style={styles.cardIndexBadge}>
                  <Text style={styles.cardIndexText}>#{index + 1}</Text>
                </View>
                <Text style={styles.clientName}>{item.clientName}</Text>
                {item.vehicleNumber ? (
                  <View style={styles.vehicleBadge}>
                    <Text style={styles.vehicleText}>{item.vehicleNumber}</Text>
                  </View>
                ) : null}
              </View>

              <Text style={styles.insurerText}>
                {item.insurerName} • {item.policyType}
              </Text>

              <View style={styles.cardBottom}>
                <Text style={styles.renewalDate}>
                  {t.renewalDateLabel.split(" ")[0]}: {item.renewalDate}
                </Text>

                <View style={styles.cardActionsRow}>
                  {item.clientPhone ? (
                    <TouchableOpacity
                      onPress={() => handleWhatsApp(item)}
                      style={styles.whatsappButton}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.whatsappButtonText}>WA</Text>
                    </TouchableOpacity>
                  ) : null}

                  {item.clientPhone ? (
                    <TouchableOpacity
                      onPress={() => handleCall(item.clientPhone)}
                      style={styles.callButton}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.callButtonText}>{t.callClient}</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            </View>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  tabContainer: {
    flexDirection: "row",
    padding: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    gap: 12,
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: "#F1F5F9",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
  },
  tabActive: {
    backgroundColor: "#1D4ED8",
    borderColor: "#1D4ED8",
  },
  tabText: {
    fontSize: 18,
    fontWeight: "700",
    color: "#475569",
  },
  tabTextActive: {
    color: "#FFFFFF",
  },
  voiceWarningCard: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1.5,
    borderColor: "#F59E0B",
    borderRadius: 12,
    padding: 14,
    margin: 12,
    marginBottom: 4,
  },
  voiceWarningHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  voiceWarningTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#B45309",
  },
  dismissBtn: {
    fontSize: 18,
    fontWeight: "800",
    color: "#78350F",
    paddingHorizontal: 8,
  },
  voiceWarningDesc: {
    fontSize: 14,
    color: "#92400E",
    lineHeight: 20,
  },
  controlBar: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
    gap: 8,
    alignItems: "center",
  },
  speakButton: {
    flex: 2,
    backgroundColor: "#1D4ED8",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 52,
  },
  speakButtonText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "800",
  },
  stopButton: {
    flex: 2,
    backgroundColor: "#DC2626",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 52,
  },
  stopButtonText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "800",
  },
  snoozeButton: {
    flex: 2,
    backgroundColor: "#059669",
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 52,
  },
  snoozeButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  batteryButton: {
    backgroundColor: "#F1F5F9",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 52,
  },
  batteryButtonText: {
    fontSize: 20,
  },
  listContent: {
    padding: 16,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 2,
    borderColor: "#FECACA",
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    marginBottom: 14,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
    gap: 8,
  },
  cardIndexBadge: {
    backgroundColor: "#FEE2E2",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  cardIndexText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#991B1B",
  },
  clientName: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0F172A",
    flex: 1,
  },
  vehicleBadge: {
    backgroundColor: "#EFF6FF",
    borderWidth: 1.5,
    borderColor: "#3B82F6",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  vehicleText: {
    fontSize: 16,
    fontWeight: "800",
    color: "#1D4ED8",
  },
  insurerText: {
    fontSize: 16,
    color: "#475569",
    marginBottom: 12,
    fontWeight: "500",
  },
  cardBottom: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#FEE2E2",
  },
  renewalDate: {
    fontSize: 16,
    fontWeight: "800",
    color: "#DC2626",
  },
  callButton: {
    backgroundColor: "#047857",
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 12,
    minHeight: 48,
    justifyContent: "center",
  },
  callButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
  },
  cardActionsRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  whatsappButton: {
    backgroundColor: "#DCFCE7",
    borderWidth: 1.5,
    borderColor: "#16A34A",
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    minHeight: 48,
    justifyContent: "center",
  },
  whatsappButtonText: {
    color: "#15803D",
    fontSize: 15,
    fontWeight: "800",
  },
  testVoiceBtn: {
    backgroundColor: "#1D4ED8",
    paddingVertical: 14,
    paddingHorizontal: 22,
    borderRadius: 12,
    marginBottom: 12,
    minHeight: 52,
    justifyContent: "center",
  },
  testVoiceBtnText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  loadingText: {
    fontSize: 18,
    color: "#64748B",
    marginTop: 12,
  },
  errorText: {
    fontSize: 18,
    color: "#DC2626",
    fontWeight: "600",
    textAlign: "center",
  },
  retryButton: {
    marginTop: 16,
    backgroundColor: "#1D4ED8",
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  retryText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "700",
  },
  emptyContainer: {
    alignItems: "center",
    paddingTop: 60,
    paddingHorizontal: 20,
  },
  emptyIcon: {
    fontSize: 54,
    marginBottom: 12,
  },
  emptyText: {
    fontSize: 20,
    color: "#64748B",
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 20,
  },
  emptyBatteryGuideBtn: {
    backgroundColor: "#F1F5F9",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
  },
  emptyBatteryGuideText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#334155",
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 18,
    elevation: 6,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: 12,
    textAlign: "center",
  },
  modalOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
    marginBottom: 8,
  },
  modalOptionActive: {
    backgroundColor: "#EFF6FF",
    borderColor: "#1D4ED8",
  },
  modalOptionText: {
    fontSize: 18,
    fontWeight: "700",
    color: "#334155",
  },
  modalOptionTextActive: {
    color: "#1D4ED8",
  },
  modalCheck: {
    fontSize: 18,
    fontWeight: "800",
    color: "#1D4ED8",
  },
  modalCancelBtn: {
    marginTop: 6,
    paddingVertical: 12,
    alignItems: "center",
    borderRadius: 12,
    backgroundColor: "#F1F5F9",
  },
  modalCancelText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#475569",
  },
});
