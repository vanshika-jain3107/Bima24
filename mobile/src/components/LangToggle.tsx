import React from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { useI18n } from "../i18n/index.js";
import { Language } from "../i18n/types.js";

export function LangToggle() {
  const { lang, setLanguage } = useI18n();

  const options: { id: Language; label: string }[] = [
    { id: "hi", label: "हिन्दी" },
    { id: "hinglish", label: "Hinglish" },
    { id: "en", label: "EN" },
  ];

  return (
    <View style={styles.container}>
      {options.map((opt) => {
        const active = lang === opt.id;
        return (
          <TouchableOpacity
            key={opt.id}
            onPress={() => setLanguage(opt.id)}
            style={[styles.button, active && styles.activeButton]}
            activeOpacity={0.7}
          >
            <Text style={[styles.text, active && styles.activeText]}>{opt.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    backgroundColor: "#E2E8F0",
    borderRadius: 12,
    padding: 4,
    alignSelf: "center",
  },
  button: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  activeButton: {
    backgroundColor: "#1D4ED8",
  },
  text: {
    fontSize: 16,
    fontWeight: "700",
    color: "#475569",
  },
  activeText: {
    color: "#FFFFFF",
  },
});
