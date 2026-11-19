import React from "react";
import { View, Text, TextInput, StyleSheet, TextInputProps } from "react-native";

export interface SeniorInputProps extends TextInputProps {
  label: string;
  error?: string | null;
  helper?: string;
}

export function SeniorInput({
  label,
  error,
  helper,
  style,
  ...inputProps
}: SeniorInputProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[
          styles.input,
          error ? styles.inputError : styles.inputNormal,
          style,
        ]}
        placeholderTextColor="#94A3B8"
        {...inputProps}
      />
      {error ? (
        <Text style={styles.errorText}>⚠️ {error}</Text>
      ) : helper ? (
        <Text style={styles.helperText}>{helper}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 8,
  },
  label: {
    fontSize: 18,
    fontWeight: "700",
    color: "#1E293B",
    marginBottom: 6,
  },
  input: {
    minHeight: 60,
    borderRadius: 12,
    borderWidth: 2,
    paddingHorizontal: 16,
    fontSize: 19,
    color: "#0F172A",
    backgroundColor: "#FFFFFF",
  },
  inputNormal: {
    borderColor: "#CBD5E1",
  },
  inputError: {
    borderColor: "#DC2626",
    backgroundColor: "#FEF2F2",
  },
  errorText: {
    fontSize: 15,
    color: "#DC2626",
    fontWeight: "600",
    marginTop: 4,
  },
  helperText: {
    fontSize: 14,
    color: "#64748B",
    marginTop: 4,
  },
});
