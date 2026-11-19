import React from "react";
import { TouchableOpacity, Text, StyleSheet, ActivityIndicator, View } from "react-native";

export interface BigButtonProps {
  title: string;
  subtitle?: string;
  icon?: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "success" | "danger" | "outline";
  loading?: boolean;
  disabled?: boolean;
}

export function BigButton({
  title,
  subtitle,
  icon,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
}: BigButtonProps) {
  const isOutline = variant === "outline";

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      disabled={disabled || loading}
      style={[
        styles.button,
        styles[variant],
        disabled && styles.disabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="large" color={isOutline ? "#1E293B" : "#FFFFFF"} />
      ) : (
        <View style={styles.content}>
          <Text
            style={[
              styles.text,
              isOutline ? styles.textOutline : styles.textLight,
            ]}
          >
            {icon ? `${icon}  ` : ""}
            {title}
          </Text>
          {subtitle ? (
            <Text
              style={[
                styles.subtitle,
                isOutline ? styles.subtitleOutline : styles.subtitleLight,
              ]}
            >
              {subtitle}
            </Text>
          ) : null}
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 68,
    borderRadius: 16,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 14,
    paddingHorizontal: 20,
    marginVertical: 8,
    elevation: 3,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  primary: {
    backgroundColor: "#1D4ED8", // High-contrast Deep Blue
  },
  secondary: {
    backgroundColor: "#334155", // Slate dark
  },
  success: {
    backgroundColor: "#047857", // Emerald green
  },
  danger: {
    backgroundColor: "#B91C1C", // Red
  },
  outline: {
    backgroundColor: "#FFFFFF",
    borderWidth: 2,
    borderColor: "#CBD5E1",
  },
  disabled: {
    opacity: 0.5,
  },
  content: {
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  textLight: {
    color: "#FFFFFF",
  },
  textOutline: {
    color: "#0F172A",
  },
  subtitle: {
    fontSize: 15,
    marginTop: 4,
    textAlign: "center",
  },
  subtitleLight: {
    color: "#E2E8F0",
  },
  subtitleOutline: {
    color: "#64748B",
  },
});
