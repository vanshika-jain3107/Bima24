import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  TouchableOpacity,
} from "react-native";
import { useRouter } from "expo-router";
import { useI18n } from "../../src/i18n/index";
import { BigButton } from "../../src/components/BigButton";
import { SeniorInput } from "../../src/components/SeniorInput";
import { AuditBanner } from "../../src/components/AuditBanner";
import { PolicyInput } from "../../src/lib/schemas/policy";
import { generateUUID } from "../../src/lib/uuid";
import { addToOutbox } from "../../src/db/index";
import { flushOutbox } from "../../src/lib/sync";
import { getPendingReviewItems, clearReviewItems, ReviewItem } from "../../src/lib/reviewStore";
import { speakReadback, stopSpeech } from "../../src/lib/speech";
import { syncAllRenewalAlarms } from "../../src/lib/alarms";

const CATEGORY_OPTIONS = [
  { id: "motor", label: "Motor (Car/Bike)", isMotor: true, defaultType: "Comprehensive" },
  { id: "stock", label: "Stock (स्टॉक)", isMotor: false, defaultType: "Stock" },
  { id: "factory", label: "Factory (फैक्ट्री)", isMotor: false, defaultType: "Factory" },
  { id: "machine", label: "Machine (मशीन)", isMotor: false, defaultType: "Machine" },
  { id: "shop", label: "Shop / Godown", isMotor: false, defaultType: "Shop" },
  { id: "health", label: "Health", isMotor: false, defaultType: "Health" },
  { id: "fire", label: "Fire", isMotor: false, defaultType: "Fire" },
  { id: "other", label: "Other", isMotor: false, defaultType: "General Insurance" },
];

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

  // Step-by-step review state
  const [currentIndex, setCurrentIndex] = useState(0);
  const [confirmedIndices, setConfirmedIndices] = useState<Set<number>>(new Set());
  // Default to step-by-step wizard when multiple records (e.g. from a notebook page)
  const [viewMode, setViewMode] = useState<"step" | "all">(() =>
    records.length > 1 ? "step" : "step"
  );

  const initialRecordsRef = useRef<ReviewItem[]>(JSON.parse(JSON.stringify(records)));
  const [saving, setSaving] = useState(false);
  const [speaking, setSpeaking] = useState(false);

  // Trigger spoken read-back if record came from voice
  useEffect(() => {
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
      if (!next[index]) return prev;
      const target = { ...next[index].data, [field]: value };

      // Dynamically clear issues associated with this field once user types a non-empty value
      const updatedIssues = next[index].issues.filter((issue) => {
        if (issue.field !== field) return true;
        if (value.trim().length > 0) return false;
        return true;
      });

      next[index] = { ...next[index], data: target, issues: updatedIssues };
      return next;
    });
  };

  const handleSelectCategory = (index: number, option: (typeof CATEGORY_OPTIONS)[0]) => {
    setRecords((prev) => {
      const next = [...prev];
      if (!next[index]) return prev;

      const current = next[index].data;
      let newVehicleNumber = current.vehicleNumber;
      if (!option.isMotor) {
        // If switching to non-motor, vehicleNumber is not required
        newVehicleNumber = null;
      }

      // Filter out vehicleNumber required issues if switching to non-motor
      const filteredIssues = option.isMotor
        ? next[index].issues
        : next[index].issues.filter((i) => i.field !== "vehicleNumber");

      next[index] = {
        ...next[index],
        data: {
          ...current,
          policyType: option.defaultType,
          vehicleNumber: newVehicleNumber,
        },
        issues: filteredIssues,
      };
      return next;
    });
  };

  const applySuggestion = (index: number, suggestion: { field: string; value: string }) => {
    updateField(index, suggestion.field as keyof PolicyInput, suggestion.value);
    setRecords((prev) => {
      const next = [...prev];
      if (!next[index]) return prev;
      next[index] = {
        ...next[index],
        issues: next[index].issues.filter((i) => i.field !== suggestion.field),
      };
      return next;
    });
  };

  const dismissIssue = (recordIndex: number, issueIndex: number) => {
    setRecords((prev) => {
      const next = [...prev];
      if (!next[recordIndex]) return prev;
      const updatedIssues = [...next[recordIndex].issues];
      updatedIssues.splice(issueIndex, 1);
      next[recordIndex] = {
        ...next[recordIndex],
        issues: updatedIssues,
      };
      return next;
    });
  };

  const markResolveDuplicate = (index: number) => {
    setRecords((prev) => {
      const next = [...prev];
      if (!next[index]) return prev;
      next[index] = {
        ...next[index],
        resolveDuplicateAction: true,
        issues: next[index].issues.filter((i) => i.code !== "DUPLICATE_ACTIVE_VEHICLE"),
      };
      return next;
    });
    Alert.alert("✓", t.duplicateAction);
  };

  const handleReset = () => {
    Alert.alert("🔄 " + t.btnReset, t.resetConfirm, [
      { text: "Cancel / रद्द करें", style: "cancel" },
      {
        text: t.btnReset,
        style: "destructive",
        onPress: () => {
          setRecords(JSON.parse(JSON.stringify(initialRecordsRef.current)));
          setConfirmedIndices(new Set());
          setCurrentIndex(0);
        },
      },
    ]);
  };

  const handleDeleteRecord = (index: number) => {
    Alert.alert(
      "🗑️ " + t.deleteRecord,
      lang === "hi"
        ? `क्या आप रिकॉर्ड #${index + 1} को हटाना चाहते हैं?`
        : `Kya aap record #${index + 1} ko hatana chahte hain?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: t.deleteRecord,
          style: "destructive",
          onPress: () => {
            setRecords((prev) => {
              const next = [...prev];
              next.splice(index, 1);
              return next;
            });
            setConfirmedIndices((prev) => {
              const next = new Set(prev);
              next.delete(index);
              return next;
            });
            if (currentIndex >= records.length - 1 && currentIndex > 0) {
              setCurrentIndex(currentIndex - 1);
            }
          },
        },
      ]
    );
  };

  const handleConfirmAndNext = () => {
    setConfirmedIndices((prev) => {
      const next = new Set(prev);
      next.add(currentIndex);
      return next;
    });

    if (currentIndex < records.length - 1) {
      setCurrentIndex((prev) => prev + 1);
    } else {
      // Reached the end! Prompt to save
      handleSaveAll(false);
    }
  };

  // Check if any error blocks saving
  const hasBlockingErrors = records.some((r) =>
    r.issues.some((i) => i.severity === "error")
  );

  const handleSaveAll = async (forceSave = false) => {
    if (records.length === 0) {
      Alert.alert(t.appName, "No records to save.");
      return;
    }

    if (hasBlockingErrors && !forceSave) {
      Alert.alert(
        "⚠️ " + t.hasErrors,
        "Kuch fields mein issues hain. Kya aap inko theek maan kar fir bhi save karna chahte hain?",
        [
          { text: "Theek Karein / Edit", style: "cancel" },
          {
            text: t.saveAnyway,
            onPress: () => handleSaveAll(true),
          },
        ]
      );
      return;
    }

    setSaving(true);
    try {
      // 1. Add to local SQLite outbox
      for (const item of records) {
        const now = new Date();
        const defaultStart = now.toISOString().slice(0, 10);
        const defaultRenewalDateObj = new Date(now);
        defaultRenewalDateObj.setFullYear(defaultRenewalDateObj.getFullYear() + 1);
        defaultRenewalDateObj.setDate(defaultRenewalDateObj.getDate() - 1);
        const defaultRenewal = defaultRenewalDateObj.toISOString().slice(0, 10);

        let sDate: string =
          item.data.startDate && /^\d{4}-\d{2}-\d{2}$/.test(item.data.startDate)
            ? item.data.startDate
            : "";
        let rDate: string =
          item.data.renewalDate && /^\d{4}-\d{2}-\d{2}$/.test(item.data.renewalDate)
            ? item.data.renewalDate
            : "";

        if (rDate && !sDate) {
          const d = new Date(rDate);
          d.setFullYear(d.getFullYear() - 1);
          d.setDate(d.getDate() + 1);
          sDate = d.toISOString().slice(0, 10);
        } else if (sDate && !rDate) {
          const d = new Date(sDate);
          d.setFullYear(d.getFullYear() + 1);
          d.setDate(d.getDate() - 1);
          rDate = d.toISOString().slice(0, 10);
        } else if (!sDate && !rDate) {
          sDate = defaultStart;
          rDate = defaultRenewal;
        } else if (sDate && rDate && rDate <= sDate) {
          const d = new Date(rDate);
          d.setFullYear(d.getFullYear() - 1);
          d.setDate(d.getDate() + 1);
          sDate = d.toISOString().slice(0, 10);
        }

        const sanitizedData: PolicyInput = {
          clientId: item.data.clientId || generateUUID(),
          vehicleNumber: item.data.vehicleNumber
            ? item.data.vehicleNumber.toUpperCase().replace(/\s+/g, "")
            : null,
          insurerName: (item.data.insurerName || "General Insurance").trim(),
          policyType: (item.data.policyType || "Comprehensive").trim(),
          startDate: sDate,
          renewalDate: rDate,
          clientName: (item.data.clientName || "Valued Client").trim(),
          clientPhone:
            item.data.clientPhone &&
            item.data.clientPhone.replace(/\D/g, "").length === 10
              ? item.data.clientPhone.replace(/\D/g, "")
              : null,
          referenceName: item.data.referenceName ? item.data.referenceName.trim() : null,
          source: (item.data.source as PolicyInput["source"]) || "manual",
          notes: item.data.notes ? item.data.notes.trim() : null,
        };

        await addToOutbox(sanitizedData.clientId, "policy_batch", {
          records: [sanitizedData],
        });
      }

      // 2. Flush outbox
      const syncResult = await flushOutbox();

      // 3. Re-sync 24h renewal voice alarms (trigger catch-up if any new policy is due within 24h)
      syncAllRenewalAlarms(true).catch(() => {});

      clearReviewItems();
      if (syncResult.succeeded > 0) {
        Alert.alert("✅ " + t.saveSuccess, undefined, [
          { text: t.ok, onPress: () => router.replace("/") },
        ]);
      } else {
        Alert.alert("📱 " + t.savedOffline, undefined, [
          { text: t.ok, onPress: () => router.replace("/") },
        ]);
      }
    } catch {
      clearReviewItems();
      Alert.alert("📱 " + t.savedOffline, undefined, [
        { text: t.ok, onPress: () => router.replace("/") },
      ]);
    } finally {
      setSaving(false);
    }
  };

  const currentItem = records[currentIndex];
  const isNonMotor =
    !currentItem?.data?.vehicleNumber ||
    [
      "stock",
      "factory",
      "machine",
      "machinery",
      "shop",
      "godown",
      "health",
      "fire",
      "life",
      "other",
    ].some((kw) => (currentItem?.data?.policyType || "").toLowerCase().includes(kw));

  const renderSingleCard = (item: ReviewItem, index: number) => {
    const errorCount = item.issues.filter((i) => i.severity === "error").length;
    const isCurrentNonMotor =
      !item.data.vehicleNumber ||
      [
        "stock",
        "factory",
        "machine",
        "machinery",
        "shop",
        "godown",
        "health",
        "fire",
        "life",
        "other",
      ].some((kw) => (item.data.policyType || "").toLowerCase().includes(kw));

    return (
      <View
        key={item.data.clientId}
        style={[styles.card, errorCount > 0 ? styles.cardError : styles.cardNormal]}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.cardNumber}>
            {records.length > 1 ? `Record #${index + 1}` : "Policy Details"}
          </Text>
          <View style={styles.cardHeaderRight}>
            {confirmedIndices.has(index) ? (
              <View style={styles.confirmedBadge}>
                <Text style={styles.confirmedBadgeText}>✓ Confirmed</Text>
              </View>
            ) : item.issues.length === 0 ? (
              <View style={styles.passedBadge}>
                <Text style={styles.passedBadgeText}>✓ {t.auditPassed}</Text>
              </View>
            ) : null}

            {records.length > 1 ? (
              <TouchableOpacity
                onPress={() => handleDeleteRecord(index)}
                style={styles.deleteIconButton}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Text style={styles.deleteIconText}>Remove</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

        {/* Handwritten Source Line Callout */}
        {item.rawText ? (
          <View style={styles.rawTextContainer}>
            <Text style={styles.rawTextLabel}>
              {item.data.source === "voice"
                ? "Voice Transcript:"
                : `${t.sourceLine} #${index + 1}:`}
            </Text>
            <Text style={styles.rawTextContent}>"{item.rawText}"</Text>
          </View>
        ) : null}

        {/* Category Pills (Motor, Stock, Factory, Machine, etc.) */}
        <View style={styles.categoryContainer}>
          <Text style={styles.categoryLabel}>{t.policyCategoryLabel}:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryScroll}>
            {CATEGORY_OPTIONS.map((opt) => {
              const isSelected =
                (opt.isMotor && !isCurrentNonMotor) ||
                (!opt.isMotor &&
                  (item.data.policyType || "").toLowerCase().includes(opt.id));
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.categoryPill, isSelected && styles.categoryPillActive]}
                  onPress={() => handleSelectCategory(index, opt)}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.categoryPillText,
                      isSelected && styles.categoryPillTextActive,
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Audit Banners for this card */}
        {item.issues.map((issue, issueIdx) => (
          <AuditBanner
            key={`${issue.code}-${issueIdx}`}
            issue={issue}
            onApplySuggestion={(sug) => applySuggestion(index, sug)}
            onResolveDuplicate={() => markResolveDuplicate(index)}
            onDismiss={() => dismissIssue(index, issueIdx)}
          />
        ))}

        {/* Inputs */}
        <SeniorInput
          label={t.clientNameLabel}
          value={item.data.clientName}
          onChangeText={(val) => updateField(index, "clientName", val)}
          placeholder="Client / Firm name"
        />

        {/* Vehicle Number (Only highlighted for motor policies) */}
        {!isCurrentNonMotor ? (
          <SeniorInput
            label={t.vehicleNumberLabel}
            value={item.data.vehicleNumber || ""}
            onChangeText={(val) => updateField(index, "vehicleNumber", val)}
            autoCapitalize="characters"
            placeholder="e.g. RJ42SF6516"
          />
        ) : (
          <SeniorInput
            label={`${t.vehicleNumberLabel} (Optional for non-motor)`}
            value={item.data.vehicleNumber || ""}
            onChangeText={(val) => updateField(index, "vehicleNumber", val)}
            autoCapitalize="characters"
            placeholder="Leave empty if Stock / Factory"
          />
        )}

        <SeniorInput
          label={t.policyTypeLabel}
          value={item.data.policyType}
          onChangeText={(val) => updateField(index, "policyType", val)}
          placeholder="e.g. Stock, Factory, Comprehensive, Two-Wheeler"
        />

        <SeniorInput
          label={t.insurerNameLabel}
          value={item.data.insurerName}
          onChangeText={(val) => updateField(index, "insurerName", val)}
          placeholder="e.g. Universal Sompo, ICICI Lombard, New India"
        />

        <View style={styles.datesRow}>
          <View style={styles.dateCol}>
            <SeniorInput
              label={t.startDateLabel.split(" ")[0]}
              value={item.data.startDate}
              onChangeText={(val) => updateField(index, "startDate", val)}
              placeholder="YYYY-MM-DD"
            />
          </View>
          <View style={styles.dateCol}>
            <SeniorInput
              label={t.renewalDateLabel.split(" ")[0]}
              value={item.data.renewalDate}
              onChangeText={(val) => updateField(index, "renewalDate", val)}
              placeholder="YYYY-MM-DD"
            />
          </View>
        </View>

        <SeniorInput
          label={t.clientPhoneLabel}
          value={item.data.clientPhone || ""}
          onChangeText={(val) => updateField(index, "clientPhone", val)}
          keyboardType="phone-pad"
          maxLength={10}
          placeholder="10 digit mobile (optional)"
        />

        <SeniorInput
          label={t.referenceNameLabel}
          value={item.data.referenceName || ""}
          onChangeText={(val) => updateField(index, "referenceName", val)}
          placeholder="Contact person / Reference (optional)"
        />
      </View>
    );
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>{t.reviewTitle}</Text>
          <Text style={styles.recordCount}>
            {records.length} {records.length === 1 ? "Record" : "Records found on page"}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.headerResetButton}
          onPress={handleReset}
          activeOpacity={0.7}
        >
          <Text style={styles.headerResetText}>{t.btnReset}</Text>
        </TouchableOpacity>
      </View>

      {/* Mode Switcher when multiple records */}
      {records.length > 1 ? (
        <View style={styles.modeSwitcherContainer}>
          <View style={styles.modeSwitcher}>
            <TouchableOpacity
              style={[styles.modeButton, viewMode === "step" && styles.modeButtonActive]}
              onPress={() => setViewMode("step")}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.modeButtonText,
                  viewMode === "step" && styles.modeButtonTextActive,
                ]}
              >
                {t.viewOneByOne}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modeButton, viewMode === "all" && styles.modeButtonActive]}
              onPress={() => setViewMode("all")}
              activeOpacity={0.8}
            >
              <Text
                style={[
                  styles.modeButtonText,
                  viewMode === "all" && styles.modeButtonTextActive,
                ]}
              >
                {t.viewAllList} ({records.length})
              </Text>
            </TouchableOpacity>
          </View>

          {/* Progress Bar & Record Chips in Step-by-Step Mode */}
          {viewMode === "step" ? (
            <View style={styles.stepProgressSection}>
              <View style={styles.progressBarWrapper}>
                <View
                  style={[
                    styles.progressBarFill,
                    {
                      width: `${Math.round(((currentIndex + 1) / records.length) * 100)}%`,
                    },
                  ]}
                />
              </View>

              <Text style={styles.progressCounterText}>
                {t.recordProgress} <Text style={styles.progressCounterNumber}>{currentIndex + 1}</Text> of{" "}
                <Text style={styles.progressCounterNumber}>{records.length}</Text>
              </Text>

              {/* Horizontal Chip Carousel for quick jump */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.chipsScroll}
                contentContainerStyle={styles.chipsContent}
              >
                {records.map((rec, idx) => {
                  const isCurrent = idx === currentIndex;
                  const isConfirmed = confirmedIndices.has(idx);
                  const hasErr = rec.issues.some((i) => i.severity === "error");

                  return (
                    <TouchableOpacity
                      key={rec.data.clientId}
                      style={[
                        styles.recordChip,
                        isCurrent && styles.recordChipCurrent,
                        isConfirmed && styles.recordChipConfirmed,
                        hasErr && styles.recordChipError,
                      ]}
                      onPress={() => setCurrentIndex(idx)}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.recordChipText,
                          isCurrent && styles.recordChipTextCurrent,
                        ]}
                      >
                        {isConfirmed ? `✓ ${idx + 1}` : `${idx + 1}`}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Step Mode: Render only current card */}
      {viewMode === "step" && currentItem ? (
        <View>
          {renderSingleCard(currentItem, currentIndex)}

          {/* Step Navigation Action Controls */}
          <View style={styles.stepControlsContainer}>
            <View style={styles.stepNavigationRow}>
              {currentIndex > 0 ? (
                <TouchableOpacity
                  style={styles.stepPrevButton}
                  onPress={() => setCurrentIndex((prev) => prev - 1)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.stepPrevButtonText}>{t.previousRecord}</Text>
                </TouchableOpacity>
              ) : (
                <View style={{ flex: 1 }} />
              )}

              <TouchableOpacity
                style={styles.stepNextButton}
                onPress={handleConfirmAndNext}
                activeOpacity={0.8}
              >
                <Text style={styles.stepNextButtonText}>
                  {currentIndex < records.length - 1
                    ? t.confirmAndNext
                    : `${t.saveAll} (${records.length})`}
                </Text>
              </TouchableOpacity>
            </View>

            {/* Quick Save All Floating button */}
            <TouchableOpacity
              style={styles.quickSaveButton}
              onPress={() => handleSaveAll(false)}
              disabled={saving}
              activeOpacity={0.8}
            >
              <Text style={styles.quickSaveText}>
                {saving ? t.saving : `${t.saveAll} (${records.length} Policies)`}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        /* All Mode: Render all cards */
        <View>
          {records.map((item, index) => renderSingleCard(item, index))}

          {hasBlockingErrors ? (
            <View style={styles.blockingWarning}>
              <Text style={styles.blockingWarningText}>{t.hasErrors}</Text>
            </View>
          ) : null}

          <View style={styles.saveContainer}>
            <BigButton
              title={saving ? t.saving : `${t.saveAll} (${records.length} Policies)`}
              variant="primary"
              onPress={() => handleSaveAll(false)}
              loading={saving}
            />

            <TouchableOpacity
              style={styles.bottomResetButton}
              onPress={handleReset}
              activeOpacity={0.7}
            >
              <Text style={styles.bottomResetText}>{t.btnReset}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    paddingBottom: 70,
    backgroundColor: "#F8FAFC",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  title: {
    fontSize: 26,
    fontWeight: "800",
    color: "#0F172A",
  },
  recordCount: {
    fontSize: 16,
    fontWeight: "600",
    color: "#64748B",
    marginTop: 2,
  },
  headerResetButton: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    elevation: 1,
  },
  headerResetText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#475569",
  },
  modeSwitcherContainer: {
    marginBottom: 16,
  },
  modeSwitcher: {
    flexDirection: "row",
    backgroundColor: "#E2E8F0",
    borderRadius: 12,
    padding: 4,
    marginBottom: 12,
  },
  modeButton: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: 10,
  },
  modeButtonActive: {
    backgroundColor: "#FFFFFF",
    elevation: 2,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  modeButtonText: {
    fontSize: 15,
    fontWeight: "700",
    color: "#64748B",
  },
  modeButtonTextActive: {
    color: "#1D4ED8",
    fontWeight: "800",
  },
  stepProgressSection: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
  },
  progressBarWrapper: {
    height: 8,
    backgroundColor: "#F1F5F9",
    borderRadius: 4,
    overflow: "hidden",
    marginBottom: 8,
  },
  progressBarFill: {
    height: "100%",
    backgroundColor: "#10B981",
    borderRadius: 4,
  },
  progressCounterText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#334155",
    textAlign: "center",
    marginBottom: 10,
  },
  progressCounterNumber: {
    color: "#1D4ED8",
    fontWeight: "900",
    fontSize: 18,
  },
  chipsScroll: {
    flexGrow: 0,
  },
  chipsContent: {
    gap: 8,
  },
  recordChip: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#F1F5F9",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    alignItems: "center",
    justifyContent: "center",
  },
  recordChipCurrent: {
    backgroundColor: "#1D4ED8",
    borderColor: "#1D4ED8",
  },
  recordChipConfirmed: {
    backgroundColor: "#DCFCE7",
    borderColor: "#10B981",
  },
  recordChipError: {
    borderColor: "#EF4444",
  },
  recordChipText: {
    fontSize: 15,
    fontWeight: "800",
    color: "#475569",
  },
  recordChipTextCurrent: {
    color: "#FFFFFF",
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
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
    marginBottom: 12,
  },
  cardNumber: {
    fontSize: 22,
    fontWeight: "800",
    color: "#0F172A",
  },
  cardHeaderRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  confirmedBadge: {
    backgroundColor: "#DCFCE7",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  confirmedBadgeText: {
    color: "#166534",
    fontWeight: "800",
    fontSize: 14,
  },
  passedBadge: {
    backgroundColor: "#EFF6FF",
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  passedBadgeText: {
    color: "#1D4ED8",
    fontWeight: "700",
    fontSize: 14,
  },
  deleteIconButton: {
    padding: 6,
  },
  deleteIconText: {
    fontSize: 20,
  },
  rawTextContainer: {
    backgroundColor: "#F8FAFC",
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    borderLeftWidth: 5,
    borderLeftColor: "#3B82F6",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  rawTextLabel: {
    fontSize: 14,
    fontWeight: "800",
    color: "#1E293B",
    marginBottom: 4,
  },
  rawTextContent: {
    fontSize: 17,
    color: "#0F172A",
    fontFamily: "monospace",
    fontWeight: "600",
    lineHeight: 24,
  },
  categoryContainer: {
    marginBottom: 14,
  },
  categoryLabel: {
    fontSize: 15,
    fontWeight: "700",
    color: "#334155",
    marginBottom: 6,
  },
  categoryScroll: {
    flexGrow: 0,
  },
  categoryPill: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: "#F1F5F9",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    marginRight: 8,
  },
  categoryPillActive: {
    backgroundColor: "#1D4ED8",
    borderColor: "#1D4ED8",
  },
  categoryPillText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#475569",
  },
  categoryPillTextActive: {
    color: "#FFFFFF",
  },
  datesRow: {
    flexDirection: "row",
    gap: 12,
  },
  dateCol: {
    flex: 1,
  },
  stepControlsContainer: {
    marginTop: 8,
    gap: 12,
    marginBottom: 30,
  },
  stepNavigationRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "center",
  },
  stepPrevButton: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    borderWidth: 2,
    borderColor: "#CBD5E1",
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 56,
  },
  stepPrevButtonText: {
    fontSize: 17,
    fontWeight: "700",
    color: "#334155",
  },
  stepNextButton: {
    flex: 2,
    backgroundColor: "#059669",
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 56,
    elevation: 2,
  },
  stepNextButtonText: {
    fontSize: 18,
    fontWeight: "800",
    color: "#FFFFFF",
  },
  quickSaveButton: {
    backgroundColor: "#1D4ED8",
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 52,
  },
  quickSaveText: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "800",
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
    gap: 12,
    marginBottom: 40,
  },
  bottomResetButton: {
    backgroundColor: "#FFFFFF",
    borderWidth: 2,
    borderColor: "#CBD5E1",
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  bottomResetText: {
    fontSize: 17,
    fontWeight: "700",
    color: "#475569",
  },
});
