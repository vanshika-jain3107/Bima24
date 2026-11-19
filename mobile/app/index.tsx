import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, RefreshControl } from "react-native";
import { useRouter } from "expo-router";
import { useI18n } from "../src/i18n/index.js";
import { BigButton } from "../src/components/BigButton.js";
import { LangToggle } from "../src/components/LangToggle.js";
import { getPendingOutbox } from "../src/db/index.js";
import { flushOutbox } from "../src/lib/sync.js";

export default function HomeScreen() {
  const { t } = useI18n();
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

  useEffect(() => {
    checkSyncStatus();
  }, []);

  const onRefresh = async () => {
    setRefreshing(true);
    await flushOutbox();
    await checkSyncStatus();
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

      {/* Exactly 3 Big Buttons */}
      <View style={styles.actionsContainer}>
        {/* Button 1: Add Policy */}
        <BigButton
          title={t.btnAddPolicy}
          icon="➕"
          variant="primary"
          onPress={() => router.push("/add")}
        />

        {/* Button 2: Due Tomorrow / This Week */}
        <BigButton
          title={t.btnDueTomorrow}
          icon="⏰"
          variant="success"
          onPress={() => router.push("/due")}
        />

        {/* Button 3: Search & Export */}
        <BigButton
          title={t.btnSearchExport}
          icon="🔍"
          variant="secondary"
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
    marginBottom: 24,
  },
  appTitle: {
    fontSize: 32,
    fontWeight: "900",
    color: "#1D4ED8",
    letterSpacing: 0.5,
  },
  tagline: {
    fontSize: 18,
    color: "#64748B",
    marginTop: 4,
    fontWeight: "600",
  },
  actionsContainer: {
    flex: 1,
    justifyContent: "center",
    gap: 12,
  },
  footer: {
    marginTop: 32,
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
    backgroundColor: "#16A34A",
  },
  syncDotPending: {
    backgroundColor: "#EAB308",
  },
  syncText: {
    fontSize: 16,
    fontWeight: "600",
    color: "#475569",
  },
  langWrapper: {
    marginBottom: 8,
  },
});
