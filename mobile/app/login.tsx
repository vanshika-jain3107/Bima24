import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from "react-native";
import { supabase } from "../src/lib/supabase.js";
import { useI18n } from "../src/i18n/index.js";
import { BigButton } from "../src/components/BigButton.js";
import { SeniorInput } from "../src/components/SeniorInput.js";
import { LangToggle } from "../src/components/LangToggle.js";

export default function LoginScreen() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleLogin = async () => {
    if (!email.trim() || !password.trim()) {
      setErrorMessage(t.loginError);
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: password.trim(),
      });

      if (error) {
        setErrorMessage(error.message || t.loginError);
      }
    } catch {
      setErrorMessage(t.loginError);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.keyboardContainer}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.title}>Bima24</Text>
          <Text style={styles.tagline}>{t.tagline}</Text>
          <View style={styles.toggleWrapper}>
            <LangToggle />
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t.loginTitle}</Text>

          <SeniorInput
            label={t.emailLabel}
            value={email}
            onChangeText={setEmail}
            placeholder="agent@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <SeniorInput
            label={t.passwordLabel}
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            secureTextEntry
          />

          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>⚠️ {errorMessage}</Text>
            </View>
          ) : null}

          <View style={styles.buttonWrapper}>
            <BigButton
              title={loading ? t.loggingIn : t.btnLogin}
              icon="🔐"
              onPress={handleLogin}
              loading={loading}
              variant="primary"
            />
          </View>
        </View>

        <View style={styles.footer}>
          <Text style={styles.privacy}>{t.privacyNotice}</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: "#F1F5F9",
  },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 24,
  },
  header: {
    alignItems: "center",
    marginBottom: 28,
  },
  title: {
    fontSize: 40,
    fontWeight: "900",
    color: "#1D4ED8",
    letterSpacing: 1,
  },
  tagline: {
    fontSize: 18,
    color: "#475569",
    marginTop: 4,
    fontWeight: "500",
  },
  toggleWrapper: {
    marginTop: 16,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 24,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    elevation: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  cardTitle: {
    fontSize: 24,
    fontWeight: "800",
    color: "#0F172A",
    marginBottom: 16,
    textAlign: "center",
  },
  errorBanner: {
    backgroundColor: "#FEE2E2",
    borderRadius: 12,
    padding: 12,
    marginVertical: 10,
    borderWidth: 1,
    borderColor: "#FCA5A5",
  },
  errorText: {
    fontSize: 16,
    color: "#B91C1C",
    fontWeight: "600",
  },
  buttonWrapper: {
    marginTop: 12,
  },
  footer: {
    marginTop: 24,
    alignItems: "center",
  },
  privacy: {
    fontSize: 14,
    color: "#64748B",
    textAlign: "center",
  },
});
