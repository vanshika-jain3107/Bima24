import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { AuditIssue } from "../lib/schemas/audit";
import { useI18n } from "../i18n/index";

export interface AuditBannerProps {
  issue: AuditIssue;
  onApplySuggestion?: (suggestion: { field: string; value: string }) => void;
  onResolveDuplicate?: () => void;
  onDismiss?: () => void;
}

export function AuditBanner({
  issue,
  onApplySuggestion,
  onResolveDuplicate,
  onDismiss,
}: AuditBannerProps) {
  const { lang, t } = useI18n();

  const isError = issue.severity === "error";
  const messageText = issue.message[lang] || issue.message.hinglish || issue.message.en;

  const isDuplicate = issue.code === "DUPLICATE_ACTIVE_VEHICLE";

  return (
    <View style={[styles.container, isError ? styles.errorContainer : styles.warningContainer]}>
      <View style={styles.textRow}>
        <Text style={styles.icon}>{isError ? "🛑" : "⚠️"}</Text>
        <Text style={[styles.message, isError ? styles.errorMessage : styles.warningMessage]}>
          {messageText}
        </Text>
      </View>

      <View style={styles.actionRow}>
        {issue.suggestion && onApplySuggestion ? (
          <TouchableOpacity
            style={styles.suggestionButton}
            onPress={() => onApplySuggestion(issue.suggestion!)}
            activeOpacity={0.7}
          >
            <Text style={styles.suggestionButtonText}>
              ✓ {t.applySuggestion}: "{issue.suggestion.value}"
            </Text>
          </TouchableOpacity>
        ) : null}

        {isDuplicate && onResolveDuplicate ? (
          <TouchableOpacity
            style={styles.duplicateButton}
            onPress={onResolveDuplicate}
            activeOpacity={0.7}
          >
            <Text style={styles.duplicateButtonText}>🔄 {t.duplicateAction}</Text>
          </TouchableOpacity>
        ) : null}

        {onDismiss ? (
          <TouchableOpacity
            style={styles.dismissButton}
            onPress={onDismiss}
            activeOpacity={0.7}
          >
            <Text style={styles.dismissButtonText}>{t.dismissIssue}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 12,
    borderWidth: 1.5,
    padding: 14,
    marginVertical: 6,
  },
  errorContainer: {
    backgroundColor: "#FEF2F2",
    borderColor: "#DC2626",
  },
  warningContainer: {
    backgroundColor: "#FFFBEB",
    borderColor: "#F59E0B",
  },
  textRow: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  icon: {
    fontSize: 20,
    marginRight: 10,
    marginTop: 1,
  },
  message: {
    fontSize: 16,
    fontWeight: "700",
    flex: 1,
    lineHeight: 22,
  },
  errorMessage: {
    color: "#991B1B",
  },
  warningMessage: {
    color: "#92400E",
  },
  actionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 8,
  },
  suggestionButton: {
    backgroundColor: "#1D4ED8",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignSelf: "flex-start",
  },
  suggestionButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  duplicateButton: {
    backgroundColor: "#047857",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignSelf: "flex-start",
  },
  duplicateButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: "700",
  },
  dismissButton: {
    backgroundColor: "#F1F5F9",
    borderWidth: 1.5,
    borderColor: "#94A3B8",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    alignSelf: "flex-start",
  },
  dismissButtonText: {
    color: "#334155",
    fontSize: 14,
    fontWeight: "700",
  },
});
