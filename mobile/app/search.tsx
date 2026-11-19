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
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useI18n } from "../src/i18n/index.js";
import { SeniorInput } from "../src/components/SeniorInput.js";
import { apiFetch } from "../src/lib/api.js";
import { Policy } from "../src/lib/schemas/policy.js";
import { supabase } from "../src/lib/supabase.js";
import { env } from "../src/config/env.js";

export default function SearchScreen() {
  const { t } = useI18n();
  const router = useRouter();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [isExporting, setIsExporting] = useState(false);

  const { data, isLoading, error, refetch, isRefetching } = useQuery<{ items: Policy[] }>({
    queryKey: ["policies", searchQuery, statusFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.append("q", searchQuery.trim());
      if (statusFilter) params.append("status", statusFilter);
      return apiFetch<{ items: Policy[] }>(`/api/policies?${params.toString()}`);
    },
  });

  const handleCall = (phone: string | null) => {
    if (phone) {
      Linking.openURL(`tel:${phone}`);
    }
  };

  const handleExport = async () => {
    if (policies.length === 0) {
      Alert.alert(t.appName, t.noPoliciesToExport);
      return;
    }

    try {
      setIsExporting(true);
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      const params = new URLSearchParams();
      if (searchQuery.trim()) params.append("q", searchQuery.trim());
      if (statusFilter) params.append("status", statusFilter);

      const downloadUrl = `${env.EXPO_PUBLIC_API_BASE_URL.replace(/\/$/, "")}/api/export.xlsx?${params.toString()}`;
      const targetUri = `${FileSystem.cacheDirectory || ""}Bima24_Policies_${Date.now()}.xlsx`;

      const downloadResult = await FileSystem.downloadAsync(downloadUrl, targetUri, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });

      if (downloadResult.status !== 200) {
        throw new Error(`Download failed with status ${downloadResult.status}`);
      }

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloadResult.uri, {
          mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          dialogTitle: t.btnSearchExport,
          UTI: "com.microsoft.excel.xlsx",
        });
      } else {
        Alert.alert(t.appName, t.exportSuccess);
      }
    } catch {
      Alert.alert(t.appName, t.error);
    } finally {
      setIsExporting(false);
    }
  };

  const policies = data?.items || [];

  return (
    <View style={styles.container}>
      {/* Search Input & Filters */}
      <View style={styles.header}>
        <SeniorInput
          label={t.searchTitle}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t.searchPlaceholder}
          autoCapitalize="none"
        />

        {/* Filter Pills */}
        <View style={styles.filtersRow}>
          {[
            { id: "active", label: t.filterActive },
            { id: "renewed", label: t.filterRenewed },
            { id: "", label: t.filterAll },
          ].map((f) => {
            const active = statusFilter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => setStatusFilter(f.id)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Export & Share Button */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.exportButton}
            onPress={handleExport}
            disabled={isExporting}
            activeOpacity={0.8}
          >
            {isExporting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.exportButtonText}>{t.exportToExcel}</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* List */}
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
              <Text style={styles.emptyIcon}>🔍</Text>
              <Text style={styles.emptyText}>{t.noPoliciesFound}</Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => router.push(`/policy/${item.id}`)}
              style={styles.card}
            >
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
                  📅 {t.renewalDateLabel.split(" ")[0]}: {item.renewalDate}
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
            </TouchableOpacity>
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
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E2E8F0",
  },
  filtersRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 8,
  },
  filterPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: "#F1F5F9",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
  },
  filterPillActive: {
    backgroundColor: "#1D4ED8",
    borderColor: "#1D4ED8",
  },
  filterText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#475569",
  },
  filterTextActive: {
    color: "#FFFFFF",
  },
  actionRow: {
    marginTop: 10,
  },
  exportButton: {
    backgroundColor: "#059669",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 50,
  },
  exportButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    fontWeight: "800",
  },
  listContent: {
    padding: 16,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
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
    borderTopColor: "#F1F5F9",
  },
  renewalDate: {
    fontSize: 17,
    fontWeight: "700",
    color: "#1E293B",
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
