import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  TouchableOpacity,
} from "react-native";
import { useRouter } from "expo-router";
import { useI18n } from "../../src/i18n/index.js";
import { BigButton } from "../../src/components/BigButton.js";
import { SeniorInput } from "../../src/components/SeniorInput.js";
import { AuditBanner } from "../../src/components/AuditBanner.js";
import { AuditIssue } from "../../src/lib/schemas/audit.js";
import { PolicyInput } from "../../src/lib/schemas/policy.js";
import { generateUUID } from "../../src/lib/uuid.js";
import { addToOutbox } from "../../src/db/index.js";
import { flushOutbox } from "../../src/lib/sync.js";
import { getPendingReviewItems, clearReviewItems, ReviewItem } from "../../src/lib/reviewStore.js";
import { speakReadback, stopSpeech } from "../../src/lib/speech.js";

export default function ReviewScreen() {
  const { t, lang } = useI18n();
  const router = useRouter();

  // Load from reviewStore if present, or fallback to a starter record
  const [records, setRecords] = useState<ReviewItem[]>(() => {
    const existing = getPendingReviewItems();
    if (existing.length > 0) {
      return existing;
    }
    return [
      {
        data: {
          clientId: generateUUID(),
          clientName: "Rajesh Sharma",
          clientPhone: "9829012345",
          vehicleNumber: "RJ14CA1234",
          insurerName: "ICICI Lombard",
          policyType: "Comprehensive",
          startDate: "2025-01-05",
          renewalDate: "2026-01-04",
          referenceName: "Mohan ji",
          source: "manual",
          notes: null,
        },
        issues: [],
      },
    ];
  });

  const [saving, setSaving] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  // Trigger spoken read-back if record came from voice
  React.useEffect(() => {
    const first = records[0];
    if (first && first.data.source === "voice") {
      setSpeaking(true);
      speakReadback({
        clientName: first.data.clientName,
        vehicleNumber: first.data.vehicleNumber,
        renewalDate: first.data.renewalDate,
        lang,
        onDone: () => setSpeaking(false),
      });
    }

    return () => {
      stopSpeech();
    };
  }, []);

  const updateField = (index: number, field: keyof PolicyInput, value: string) => {
    setRecords((prev) => {
      const next = [...prev];
      const target = { ...next[index].data, [field]: value };
      next[index] = { ...next[index], data: target };
      return next;
    });
  };

  const applySuggestion = (index: number, suggestion: { field: string; value: string }) => {
    updateField(index, suggestion.field as keyof PolicyInput, suggestion.value);
    // Clear issue after applying
    setRecords((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        issues: next[index].issues.filter((i) => i.field !== suggestion.field),
      };
      return next;
    });
  };

  const markResolveDuplicate = (index: number) => {
    setRecords((prev) => {
      const next = [...prev];
      next[index] = {
        ...next[index],
        resolveDuplicateAction: true,
        issues: next[index].issues.filter((i) => i.code !== "DUPLICATE_ACTIVE_VEHICLE"),
      };
      return next;
    });
    Alert.alert("✓", t.duplicateAction);
  };

  // Check if any error blocks saving
  const hasBlockingErrors = records.some((r) =>
    r.issues.some((i) => i.severity === "error")
  );

  const handleSaveAll = async () => {
    if (hasBlockingErrors) {
      Alert.alert("⚠️", t.hasErrors);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        records: records.map((r) => r.data),
        acceptedWarnings: records.map((r) =>
          r.issues.filter((i) => i.severity === "warning").map((i) => i.code)
        ),
      };

      // 1. Add to local SQLite outbox
      for (const item of records) {
        await addToOutbox(item.data.clientId, "policy_batch", {
          records: [item.data],
        });
      }

      // 2. Flush outbox
      const syncResult = await flushOutbox();

      if (syncResult.succeeded > 0) {
        clearReviewItems();
        Alert.alert("✅ " + t.saveSuccess, undefined, [
          { text: t.ok, onPress: () => router.replace("/") },
        ]);
      } else {
        clearReviewItems();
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
      <View style={styles.header}>
        <Text style={styles.title}>{t.reviewTitle}</Text>
        <Text style={styles.recordCount}>
          {records.length} {records.length === 1 ? "Record" : "Records"}
        </Text>
      </View>

      {records.map((item, index) => {
        const errorCount = item.issues.filter((i) => i.severity === "error").length;

        return (
          <View
            key={item.data.clientId}
            style={[styles.card, errorCount > 0 ? styles.cardError : styles.cardNormal]}
          >
            <View style={styles.cardHeader}>
              <Text style={styles.cardNumber}>Card #{index + 1}</Text>
              {item.issues.length === 0 ? (
                <View style={styles.passedBadge}>
                  <Text style={styles.passedBadgeText}>✓ {t.auditPassed}</Text>
                </View>
              ) : null}
            </View>

            {item.rawText ? (
              <View style={styles.rawTextContainer}>
                <Text style={styles.rawTextLabel}>
                  {item.data.source === "voice" ? "🗣️ Voice Transcript:" : "📝 Source Text:"}
                </Text>
                <Text style={styles.rawTextContent}>"{item.rawText}"</Text>
              </View>
            ) : null}

            {item.data.source === "voice" ? (
              <TouchableOpacity
                style={styles.speakButton}
                onPress={() => {
                  setSpeaking(true);
                  speakReadback({
                    clientName: item.data.clientName,
                    vehicleNumber: item.data.vehicleNumber,
                    renewalDate: item.data.renewalDate,
                    lang,
                    onDone: () => setSpeaking(false),
                  });
                }}
              >
                <Text style={styles.speakButtonText}>
                  🔊 {speaking ? "बोल रहा है..." : "दोबारा बोलकर सुनाएं / Listen Again"}
                </Text>
              </TouchableOpacity>
            ) : null}

            {/* Audit Banners for this card */}
            {item.issues.map((issue, issueIdx) => (
              <AuditBanner
                key={`${issue.code}-${issueIdx}`}
                issue={issue}
                onApplySuggestion={(sug) => applySuggestion(index, sug)}
                onResolveDuplicate={() => markResolveDuplicate(index)}
              />
            ))}

            <SeniorInput
              label={t.clientNameLabel}
              value={item.data.clientName}
              onChangeText={(val) => updateField(index, "clientName", val)}
            />

            <SeniorInput
              label={t.clientPhoneLabel}
              value={item.data.clientPhone || ""}
              onChangeText={(val) => updateField(index, "clientPhone", val)}
              keyboardType="phone-pad"
              maxLength={10}
            />

            <SeniorInput
              label={t.vehicleNumberLabel}
              value={item.data.vehicleNumber || ""}
              onChangeText={(val) => updateField(index, "vehicleNumber", val)}
              autoCapitalize="characters"
            />

            <SeniorInput
              label={t.insurerNameLabel}
              value={item.data.insurerName}
              onChangeText={(val) => updateField(index, "insurerName", val)}
            />

            <SeniorInput
              label={t.startDateLabel}
              value={item.data.startDate}
              onChangeText={(val) => updateField(index, "startDate", val)}
            />

            <SeniorInput
              label={t.renewalDateLabel}
              value={item.data.renewalDate}
              onChangeText={(val) => updateField(index, "renewalDate", val)}
            />
          </View>
        );
      })}

      {hasBlockingErrors ? (
        <View style={styles.blockingWarning}>
          <Text style={styles.blockingWarningText}>⚠️ {t.hasErrors}</Text>
        </View>
      ) : null}

      <View style={styles.saveContainer}>
        <BigButton
          title={saving ? t.saving : t.saveAll}
          icon="💾"
          variant={hasBlockingErrors ? "secondary" : "primary"}
          onPress={handleSaveAll}
          disabled={hasBlockingErrors || saving}
          loading={saving}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    backgroundColor: "#F8FAFC",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: "#0F172A",
  },
  recordCount: {
    fontSize: 18,
    fontWeight: "700",
    color: "#64748B",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
    borderWidth: 2,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  cardNormal: {
    borderColor: "#E2E8F0",
  },
  cardError: {
    borderColor: "#FCA5A5",
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  cardNumber: {
    fontSize: 20,
    fontWeight: "800",
    color: "#1E293B",
  },
  rawTextContainer: {
    backgroundColor: "#F1F5F9",
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: "#3B82F6",
  },
  rawTextLabel: {
    fontSize: 14,
    fontWeight: "700",
    color: "#475569",
    marginBottom: 2,
  },
  rawTextContent: {
    fontSize: 16,
    color: "#0F172A",
    fontStyle: "italic",
  },
  speakButton: {
    backgroundColor: "#EFF6FF",
    borderWidth: 1.5,
    borderColor: "#3B82F6",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignSelf: "flex-start",
    marginBottom: 12,
  },
  speakButtonText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1D4ED8",
  },
  passedBadge: {
    backgroundColor: "#DCFCE7",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  passedBadgeText: {
    color: "#166534",
    fontWeight: "700",
    fontSize: 14,
  },
  blockingWarning: {
    backgroundColor: "#FEE2E2",
    borderColor: "#DC2626",
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
  },
  blockingWarningText: {
    color: "#991B1B",
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },
  saveContainer: {
    marginTop: 8,
    marginBottom: 40,
  },
});
