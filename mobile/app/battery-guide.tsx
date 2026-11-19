import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Alert,
  Linking,
} from "react-native";
import { useRouter } from "expo-router";
import * as IntentLauncher from "expo-intent-launcher";
import { useI18n } from "../src/i18n/index.js";
import { testAlarmIn10Seconds } from "../src/lib/alarms.js";
import { log } from "../src/lib/logger.js";

export default function BatteryGuideScreen() {
  const { t } = useI18n();
  const router = useRouter();
  const [testing, setTesting] = useState(false);

  const handleOpenBatterySettings = async () => {
    if (Platform.OS === "android") {
      try {
        await IntentLauncher.startActivityAsync(
          IntentLauncher.ActivityAction.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
          { data: "package:com.bima24.app" }
        );
      } catch {
        try {
          await IntentLauncher.startActivityAsync(
            IntentLauncher.ActivityAction.IGNORE_BATTERY_OPTIMIZATION_SETTINGS
          );
        } catch {
          try {
            await IntentLauncher.startActivityAsync(
              IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS,
              { data: "package:com.bima24.app" }
            );
          } catch (err) {
            log.error("Could not open battery settings intent", err);
            Linking.openSettings();
          }
        }
      }
    } else {
      Linking.openSettings();
    }
  };

  const handleOpenAppSettings = async () => {
    if (Platform.OS === "android") {
      try {
        await IntentLauncher.startActivityAsync(
          IntentLauncher.ActivityAction.APPLICATION_DETAILS_SETTINGS,
          { data: "package:com.bima24.app" }
        );
      } catch {
        Linking.openSettings();
      }
    } else {
      Linking.openSettings();
    }
  };

  const handleTestAlarm = async () => {
    setTesting(true);
    const scheduled = await testAlarmIn10Seconds();
    setTesting(false);
    if (scheduled) {
      Alert.alert(
        "🔔 " + t.appName,
        t.testAlarmScheduled,
        [{ text: t.ok }]
      );
    } else {
      Alert.alert("⚠️ " + t.appName, t.error, [{ text: t.ok }]);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Intro Banner */}
      <View style={styles.introCard}>
        <Text style={styles.introIcon}>⏰ ⚡</Text>
        <Text style={styles.introTitle}>{t.batteryGuideTitle}</Text>
        <Text style={styles.introDesc}>
          समय पर रिन्यूअल अलार्म बजने के लिए आपके फोन में Bima24 की बैटरी और ऑटो-स्टार्ट सेटिंग्स सही होना जरूरी है।
        </Text>
      </View>

      {/* Quick Action Buttons */}
      <View style={styles.actionsCard}>
        <TouchableOpacity
          style={styles.actionBtnPrimary}
          onPress={handleOpenBatterySettings}
          activeOpacity={0.8}
        >
          <Text style={styles.actionBtnPrimaryText}>{t.disableBatteryOpt}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionBtnSecondary}
          onPress={handleOpenAppSettings}
          activeOpacity={0.8}
        >
          <Text style={styles.actionBtnSecondaryText}>⚙️ {t.openSettings}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionBtnTest}
          onPress={handleTestAlarm}
          disabled={testing}
          activeOpacity={0.8}
        >
          <Text style={styles.actionBtnTestText}>{t.testAlarm10s}</Text>
        </TouchableOpacity>
      </View>

      {/* Brand Specific Instructions */}
      <View style={styles.guideCard}>
        <Text style={styles.brandTitle}>📱 {t.xiaomiGuideTitle}</Text>
        <Text style={styles.brandSteps}>{t.xiaomiGuideSteps}</Text>
      </View>

      <View style={styles.guideCard}>
        <Text style={styles.brandTitle}>📱 {t.samsungGuideTitle}</Text>
        <Text style={styles.brandSteps}>{t.samsungGuideSteps}</Text>
      </View>

      <View style={styles.guideCard}>
        <Text style={styles.brandTitle}>📱 {t.otherOemTitle}</Text>
        <Text style={styles.brandSteps}>{t.otherOemSteps}</Text>
      </View>

      {/* Done Button */}
      <TouchableOpacity
        style={styles.doneBtn}
        onPress={() => router.back()}
        activeOpacity={0.8}
      >
        <Text style={styles.doneBtnText}>✓ {t.done}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F8FAFC",
  },
  content: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },
  introCard: {
    backgroundColor: "#EFF6FF",
    borderWidth: 2,
    borderColor: "#93C5FD",
    borderRadius: 16,
    padding: 18,
    alignItems: "center",
  },
  introIcon: {
    fontSize: 36,
    marginBottom: 8,
  },
  introTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: "#1E3A8A",
    textAlign: "center",
    marginBottom: 8,
  },
  introDesc: {
    fontSize: 16,
    lineHeight: 24,
    color: "#1E40AF",
    textAlign: "center",
  },
  actionsCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  actionBtnPrimary: {
    backgroundColor: "#16A34A",
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 14,
    alignItems: "center",
    minHeight: 64,
    justifyContent: "center",
  },
  actionBtnPrimaryText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
  },
  actionBtnSecondary: {
    backgroundColor: "#1D4ED8",
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 14,
    alignItems: "center",
    minHeight: 64,
    justifyContent: "center",
  },
  actionBtnSecondaryText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "700",
  },
  actionBtnTest: {
    backgroundColor: "#F59E0B",
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 14,
    alignItems: "center",
    minHeight: 64,
    justifyContent: "center",
  },
  actionBtnTestText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "800",
  },
  guideCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    gap: 8,
  },
  brandTitle: {
    fontSize: 19,
    fontWeight: "800",
    color: "#0F172A",
  },
  brandSteps: {
    fontSize: 16,
    lineHeight: 24,
    color: "#334155",
  },
  doneBtn: {
    backgroundColor: "#334155",
    paddingVertical: 16,
    borderRadius: 14,
    alignItems: "center",
    minHeight: 64,
    justifyContent: "center",
    marginTop: 8,
  },
  doneBtnText: {
    color: "#FFFFFF",
    fontSize: 20,
    fontWeight: "800",
  },
});
