import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useI18n } from "../src/i18n/index.js";
import { apiFetch } from "../src/lib/api.js";
import { Policy } from "../src/lib/schemas/policy.js";

export default function DueScreen() {
  const { t } = useI18n();
  const [tab, setTab] = useState<"tomorrow" | "week">("tomorrow");

  const { data, isLoading, error, refetch, isRefetching } = useQuery<{ items: Policy[]; date: string }>({
    queryKey: ["policies-due", tab],
    queryFn: async () => {
      return apiFetch<{ items: Policy[]; date: string }>(`/api/policies/due?range=${tab}`);
    },
  });

  const handleCall = (phone: string | null) => {
    if (phone) {
      Linking.openURL(`tel:${phone}`);
    }
  };

  const policies = data?.items || [];

  return (
    <View style={styles.container}>
      {/* Tabs: Tomorrow vs Week */}
      <View style={styles.tabContainer}>
        <TouchableOpacity
          style={[styles.tab, tab === "tomorrow" && styles.tabActive]}
          onPress={() => setTab("tomorrow")}
        >
          <Text style={[styles.tabText, tab === "tomorrow" && styles.tabTextActive]}>
            ⏰ {t.tabTomorrow}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, tab === "week" && styles.tabActive]}
          onPress={() => setTab("week")}
        >
          <Text style={[styles.tabText, tab === "week" && styles.tabTextActive]}>
            📅 {t.tabWeek}
          </Text>
        </TouchableOpacity>
      </View>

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
            <RefreshControl refreshing={isRefetching} onRefresh={() => { refetch(); }} />
          }
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>🎉</Text>
              <Text style={styles.emptyText}>{t.noDuePolicies}</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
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
  listContent: {
    padding: 16,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 2,
    borderColor: "#FECACA", // subtle reddish alert border for due policies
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
  },
  clientName: {
    fontSize: 22,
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
    fontSize: 17,
    fontWeight: "800",
    color: "#1D4ED8",
  },
  insurerText: {
    fontSize: 17,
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
    fontSize: 17,
    fontWeight: "800",
    color: "#DC2626",
  },
  callButton: {
    backgroundColor: "#047857",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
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
    paddingTop: 80,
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
  },
});
