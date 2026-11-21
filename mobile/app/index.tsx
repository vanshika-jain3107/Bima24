import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, RefreshControl } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useI18n } from "../src/i18n/index";
import { BigButton } from "../src/components/BigButton";
import { LangToggle } from "../src/components/LangToggle";
import { getPendingOutbox } from "../src/db/index";
import { flushOutbox } from "../src/lib/sync";
import { apiFetch } from "../src/lib/api";
import { Policy } from "../src/lib/schemas/policy";

export default function HomeScreen() {
  const { t, lang } = useI18n();
  const router = useRouter();
  const [pendingCount, setPendingCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const checkSyncStatus = async () => {
    try {
      const items = await getPendingOutbox();
      setPendingCount(items.length);
    } catch {
      // ignore
    }
  };

  const { data: policiesData, refetch: refetchPolicies } = useQuery<{ items: Policy[] }>({
    queryKey: ["all-policies-count"],
    queryFn: async () => {
      return apiFetch<{ items: Policy[] }>("/api/policies?limit=100");
    },
    staleTime: 1000 * 30,
  });

  const totalCount = policiesData?.items?.length;

  useEffect(() => {
    checkSyncStatus();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await flushOutbox();
    await checkSyncStatus();
    await refetchPolicies();
    setRefreshing(false);
  };

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <View style={styles.topBanner}>
        <Text style={styles.appTitle}>Bima24</Text>
        <Text style={styles.tagline}>{t.tagline}</Text>
      </View>

      {/* Senior Action Buttons */}
      <View style={styles.actionsContainer}>
        {/* Button 1: Add Policy */}
        <BigButton
          title={t.btnAddPolicy}
          icon="➕"
          variant="primary"
          onPress={() => router.push("/add")}
        />

        {/* Button 2: All Policies (Requested by User) */}
        <BigButton
          title={t.btnAllPolicies}
          subtitle={
            totalCount !== undefined
              ? lang === "hi"
                ? `कुल ${totalCount} पॉलिसियां देखें`
                : lang === "hinglish"
                ? `Total ${totalCount} policies dekhein`
                : `View all ${totalCount} policies`
              : lang === "hi"
              ? "सभी दर्ज पॉलिसियां देखें"
              : lang === "hinglish"
              ? "Dekhein saari jodi hui policies"
              : "View all added policies"
          }
          icon="📋"
          variant="secondary"
          onPress={() => router.push({ pathname: "/search", params: { filter: "all" } })}
        />

        {/* Button 3: Due Tomorrow / This Week */}
        <BigButton
          title={t.btnDueTomorrow}
          icon="⏰"
          variant="success"
          onPress={() => router.push("/due")}
        />

        {/* Button 4: Search & Export */}
        <BigButton
          title={t.btnSearchExport}
          icon="🔍"
          variant="outline"
          onPress={() => router.push("/search")}
        />
      </View>

      {/* Footer: Sync Status and Language Toggle */}
      <View style={styles.footer}>
        <View style={styles.syncRow}>
          <View
            style={[
              styles.syncDot,
              pendingCount > 0 ? styles.syncDotPending : styles.syncDotOk,
            ]}
          />
          <Text style={styles.syncText}>
            {pendingCount > 0
              ? `${pendingCount} ${t.statusPending}`
              : t.statusSynced}
          </Text>
        </View>

        <View style={styles.langWrapper}>
          <LangToggle />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
    backgroundColor: "#F8FAFC",
    justifyContent: "space-between",
  },
  topBanner: {
    alignItems: "center",
    marginTop: 10,
    marginBottom: 16,
  },
  appTitle: {
    fontSize: 34,
    fontWeight: "900",
    color: "#1D4ED8",
    letterSpacing: 0.5,
  },
  tagline: {
    fontSize: 18,
    color: "#64748B",
    marginTop: 4,
    fontWeight: "500",
  },
  actionsContainer: {
    marginVertical: 10,
  },
  footer: {
    marginTop: 20,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: "#E2E8F0",
    alignItems: "center",
  },
  syncRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 16,
  },
  syncDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8,
  },
  syncDotOk: {
    backgroundColor: "#10B981",
  },
  syncDotPending: {
    backgroundColor: "#F59E0B",
  },
  syncText: {
    fontSize: 16,
    color: "#475569",
    fontWeight: "600",
  },
  langWrapper: {
    alignItems: "center",
  },
});
