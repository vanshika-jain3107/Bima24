import React, { useState, useEffect } from "react";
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
import { useRouter, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useI18n } from "../src/i18n/index";
import { SeniorInput } from "../src/components/SeniorInput";
import { apiFetch } from "../src/lib/api";
import { Policy } from "../src/lib/schemas/policy";
import { supabase } from "../src/lib/supabase";
import { env } from "../src/config/env";

export default function SearchScreen() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const params = useLocalSearchParams<{ filter?: string; q?: string }>();

  const [searchQuery, setSearchQuery] = useState(params.q || "");
  // Default to "" (all policies) so users immediately see all added policies
  const [statusFilter, setStatusFilter] = useState<string>(
    params.filter === "active" ? "active" : params.filter === "renewed" ? "renewed" : ""
  );
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (params.filter) {
      setStatusFilter(params.filter === "all" ? "" : params.filter);
    }
  }, [params.filter]);

  const { data, isLoading, error, refetch, isRefetching } = useQuery<{ items: Policy[] }>({
    queryKey: ["policies", searchQuery, statusFilter],
    queryFn: async () => {
      const qParams = new URLSearchParams();
      if (searchQuery.trim()) qParams.append("q", searchQuery.trim());
      if (statusFilter) qParams.append("status", statusFilter);
      return apiFetch<{ items: Policy[] }>(`/api/policies?${qParams.toString()}`);
    },
  });

  const handleCall = (phone: string | null) => {
    if (phone) {
      Linking.openURL(`tel:${phone}`);
    }
  };

  const handleWhatsApp = (
    phone: string | null,
    clientName: string,
    vehicleNumber?: string | null,
    renewalDate?: string
  ) => {
    if (!phone) return;
    const cleanPhone = phone.replace(/\D/g, "");
    const phoneWithCountry = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    const vehicleText = vehicleNumber ? ` (${vehicleNumber})` : "";
    const dateText = renewalDate ? ` ki renewal date ${renewalDate} hai.` : " renewal par hai.";
    const message =
      lang === "hi"
        ? `नमस्ते ${clientName} जी, आपकी बीमा पॉलिसी${vehicleText}${renewalDate ? ` का नवीनीकरण ${renewalDate} को देय है।` : " का नवीनीकरण देय है।"}\n- Bima24`
        : `Namaste ${clientName} ji, aapki insurance policy${vehicleText}${dateText}\n- Bima24`;

    const encoded = encodeURIComponent(message);
    Linking.openURL(`whatsapp://send?phone=${phoneWithCountry}&text=${encoded}`).catch(() => {
      Linking.openURL(`https://wa.me/${phoneWithCountry}?text=${encoded}`);
    });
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

      const qParams = new URLSearchParams();
      if (searchQuery.trim()) qParams.append("q", searchQuery.trim());
      if (statusFilter) qParams.append("status", statusFilter);

      const downloadUrl = `${env.EXPO_PUBLIC_API_BASE_URL.replace(/\/$/, "")}/api/export.xlsx?${qParams.toString()}`;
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
            { id: "", label: t.filterAll },
            { id: "active", label: t.filterActive },
            { id: "renewed", label: t.filterRenewed },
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

        {/* Results Count & Export Button */}
        <View style={styles.summaryRow}>
          <Text style={styles.summaryText}>
            📋 {t.totalPolicies}: <Text style={styles.summaryCount}>{policies.length}</Text>
          </Text>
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
              <Text style={styles.emptyIcon}>📋</Text>
              <Text style={styles.emptyTitle}>
                {searchQuery
                  ? t.noPoliciesFound
                  : lang === "hi"
                  ? "अभी कोई पॉलिसी नहीं जोड़ी गई है"
                  : "Abhi koi policy nahi jodi gayi"}
              </Text>
              <Text style={styles.emptySubtitle}>
                {searchQuery
                  ? lang === "hi"
                    ? "कृपया गाड़ी नंबर या नाम बदलकर खोजें"
                    : "Doosre vehicle number ya naam se search karein"
                  : lang === "hi"
                  ? "अपनी पहली पॉलिसी जोड़ने के लिए नीचे बटन दबाएं"
                  : "Nayi policy jodne ke liye neeche button dabayein"}
              </Text>
              <TouchableOpacity
                style={styles.emptyAddButton}
                onPress={() => router.push("/add")}
                activeOpacity={0.8}
              >
                <Text style={styles.emptyAddButtonText}>➕ {t.btnAddPolicy}</Text>
              </TouchableOpacity>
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

                <View style={styles.actionButtonsRow}>
                  {item.clientPhone ? (
                    <>
                      <TouchableOpacity
                        onPress={() =>
                          handleWhatsApp(
                            item.clientPhone,
                            item.clientName,
                            item.vehicleNumber,
                            item.renewalDate
                          )
                        }
                        style={styles.whatsappButton}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.whatsappButtonText}>💬 {t.whatsappClient}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleCall(item.clientPhone)}
                        style={styles.callButton}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.callButtonText}>📞 {t.callClient}</Text>
                      </TouchableOpacity>
                    </>
                  ) : null}
                </View>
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
    gap: 8,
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
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  summaryText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#334155",
  },
  summaryCount: {
    color: "#1D4ED8",
    fontWeight: "900",
    fontSize: 18,
  },
  exportButton: {
    backgroundColor: "#059669",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 40,
  },
  exportButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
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
    marginRight: 8,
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
    fontSize: 17,
    color: "#475569",
    marginBottom: 12,
    fontWeight: "500",
  },
  cardBottom: {
    flexDirection: "column",
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "#F1F5F9",
  },
  renewalDate: {
    fontSize: 17,
    fontWeight: "700",
    color: "#1E293B",
  },
  actionButtonsRow: {
    flexDirection: "row",
    gap: 10,
    justifyContent: "flex-end",
  },
  whatsappButton: {
    backgroundColor: "#25D366",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  whatsappButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "800",
  },
  callButton: {
    backgroundColor: "#047857",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  callButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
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
  emptyTitle: {
    fontSize: 20,
    color: "#1E293B",
    fontWeight: "800",
    textAlign: "center",
  },
  emptySubtitle: {
    fontSize: 16,
    color: "#64748B",
    marginTop: 6,
    textAlign: "center",
    lineHeight: 22,
  },
  emptyAddButton: {
    marginTop: 20,
    backgroundColor: "#1D4ED8",
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 14,
  },
  emptyAddButtonText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
  },
});
