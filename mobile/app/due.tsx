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
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useI18n } from "../src/i18n/index.js";
import { apiFetch } from "../src/lib/api.js";
import { Policy } from "../src/lib/schemas/policy.js";
import {
  speakDueRenewalsList,
  stopSpeech,
  checkHindiVoiceAvailable,
} from "../src/lib/speech.js";
import {
  snoozeRenewalAlarm,
  scheduleRenewalAlarms,
} from "../src/lib/alarms.js";

export default function DueScreen() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const { speak } = useLocalSearchParams<{ speak?: string }>();

  const [tab, setTab] = useState<"tomorrow" | "week">("tomorrow");
  const [isSpeakingState, setIsSpeakingState] = useState(false);
  const [hindiVoiceAvailable, setHindiVoiceAvailable] = useState<boolean | null>(null);
  const [dismissVoiceWarning, setDismissVoiceWarning] = useState(false);
  const hasSpokenRef = useRef(false);

  const { data, isLoading, error, refetch, isRefetching } = useQuery<{ items: Policy[]; date: string }>({
    queryKey: ["policies-due", tab],
    queryFn: async () => {
      const res = await apiFetch<{ items: Policy[]; date: string }>(`/api/policies/due?range=${tab}`);
      // Sync local alarms in the background
      if (res?.items) {
        scheduleRenewalAlarms(res.items).catch(() => {});
      }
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
    if (speak === "true" && policies.length > 0 && !hasSpokenRef.current) {
      hasSpokenRef.current = true;
      handleStartSpeaking();
    }
  }, [speak, policies]);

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
    Alert.alert("⏰ " + t.appName, t.snoozeSuccess, [{ text: t.ok }]);
  };

  const handleCall = (phone: string | null) => {
    if (phone) {
      Linking.openURL(`tel:${phone}`);
    }
  };

  return (
    <View style={styles.container}>
      {/* Tabs: Tomorrow vs Week */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, tab === "tomorrow" && styles.tabActive]}
          onPress={() => {
            handleStopSpeaking();
            setTab("tomorrow");
          }}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabText, tab === "tomorrow" && styles.tabTextActive]}>
            ⏰ {t.tabTomorrow}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, tab === "week" && styles.tabActive]}
          onPress={() => {
            handleStopSpeaking();
            setTab("week");
          }}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabText, tab === "week" && styles.tabTextActive]}>
            📅 {t.tabWeek}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Hindi Voice Warning if Missing */}
      {hindiVoiceAvailable === false && !dismissVoiceWarning && (
        <View style={styles.voiceWarningCard}>
          <View style={styles.voiceWarningHeader}>
            <Text style={styles.voiceWarningTitle}>⚠️ {t.hindiVoiceWarning}</Text>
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
              <Text style={styles.stopButtonText}>⏹️ {t.stopSpeaking}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.speakButton}
              onPress={handleStartSpeaking}
              activeOpacity={0.8}
            >
              <Text style={styles.speakButtonText}>🔊 {t.speakAloud}</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.snoozeButton}
            onPress={handleSnooze}
            activeOpacity={0.8}
          >
            <Text style={styles.snoozeButtonText}>⏰ {t.snoozeOneHour}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.batteryButton}
            onPress={() => router.push("/battery-guide")}
            activeOpacity={0.8}
          >
            <Text style={styles.batteryButtonText}>⚙️</Text>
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
          <Text style={styles.errorText}>⚠️ {t.error}</Text>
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
              <Text style={styles.emptyIcon}>🎉</Text>
              <Text style={styles.emptyText}>{t.noDuePolicies}</Text>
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
                🏢 {item.insurerName} • {item.policyType}
              </Text>

              <View style={styles.cardBottom}>
                <Text style={styles.renewalDate}>
                  ⚠️ {t.renewalDateLabel.split(" ")[0]}: {item.renewalDate}
                </Text>

                {item.clientPhone ? (
                  <TouchableOpacity
                    onPress={() => handleCall(item.clientPhone)}
                    style={styles.callButton}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.callButtonText}>📞 {t.callClient}</Text>
                  </TouchableOpacity>
                ) : null}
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
});
