import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { User } from "@supabase/supabase-js";
import { supabase } from "../src/lib/supabase";
import { apiFetch, ApiError, setAuthSessionCache } from "../src/lib/api";
import { useAuth } from "../src/context/AuthContext";
import { useI18n } from "../src/i18n/index";
import { BigButton } from "../src/components/BigButton";
import { SeniorInput } from "../src/components/SeniorInput";
import { LangToggle } from "../src/components/LangToggle";

export default function LoginScreen() {
  const { t } = useI18n();
  const { setManualSession } = useAuth();

  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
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
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: password.trim(),
      });

      if (!error && data.session) {
        setAuthSessionCache(data.session);
        return;
      }

      if (error) {
        const msg = error.message || "";
        const shouldUseProxy =
          msg.includes("fetch failed") ||
          msg.includes("UnknownHostException") ||
          msg.includes("Network request failed") ||
          msg.toLowerCase().includes("email not confirmed");

        if (shouldUseProxy) {
          const proxyRes = await apiFetch<{
            session: { access_token: string; refresh_token: string };
            user: User;
          }>("/api/auth/login", {
            method: "POST",
            body: JSON.stringify({
              email: email.trim(),
              password: password.trim(),
            }),
          });
          await setManualSession(proxyRes.session, proxyRes.user);
        } else {
          setErrorMessage(error.message || t.loginError);
        }
      }
    } catch (err: unknown) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
          ? err.message
          : t.loginError;
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async () => {
    if (!email.trim() || !password.trim()) {
      setErrorMessage(t.loginError);
      return;
    }

    if (password.trim().length < 6) {
      setErrorMessage("पासवर्ड कम से कम 6 अक्षरों का होना चाहिए (Password must be at least 6 characters)");
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      // Create & auto-confirm via server proxy so no broken localhost:3000 email link is required
      const proxyRes = await apiFetch<{
        session: { access_token: string; refresh_token: string } | null;
        user: User;
      }>("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({
          email: email.trim(),
          password: password.trim(),
          displayName: name.trim(),
          whatsappNumber: whatsapp.trim() || null,
        }),
      });

      if (proxyRes.session) {
        await setManualSession(proxyRes.session, proxyRes.user);
      } else {
        Alert.alert("Bima24", t.signupSuccess);
        setMode("login");
      }
    } catch (err: unknown) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
          ? err.message
          : t.error;
      setErrorMessage(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.keyboardContainer} edges={["top", "left", "right"]}>
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets={true}
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>Bima24</Text>
          <Text style={styles.tagline}>{t.tagline}</Text>
          <View style={styles.toggleWrapper}>
            <LangToggle />
          </View>
        </View>

        {/* Auth Card */}
        <View style={styles.card}>
          {/* Mode Tabs */}
          <View style={styles.tabContainer}>
            <TouchableOpacity
              style={[styles.tab, mode === "login" && styles.tabActive]}
              onPress={() => {
                setErrorMessage(null);
                setMode("login");
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabText, mode === "login" && styles.tabTextActive]}>
                {t.btnLogin}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tab, mode === "signup" && styles.tabActive]}
              onPress={() => {
                setErrorMessage(null);
                setMode("signup");
              }}
              activeOpacity={0.8}
            >
              <Text style={[styles.tabText, mode === "signup" && styles.tabTextActive]}>
                {t.btnSignup}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Form Fields */}
          {mode === "signup" && (
            <>
              <SeniorInput
                label={t.nameLabel}
                value={name}
                onChangeText={setName}
                placeholder="Ramesh Sharma"
                autoCapitalize="words"
              />

              <SeniorInput
                label={t.whatsappLabel}
                value={whatsapp}
                onChangeText={setWhatsapp}
                placeholder="9829012345"
                keyboardType="phone-pad"
                maxLength={10}
              />
            </>
          )}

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
              <Text style={styles.errorText}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Action Button */}
          <View style={styles.buttonWrapper}>
            <BigButton
              title={
                mode === "login"
                  ? loading
                    ? t.loggingIn
                    : t.btnLogin
                  : loading
                  ? t.signingUp
                  : t.btnSignup
              }
              onPress={mode === "login" ? handleLogin : handleSignUp}
              loading={loading}
              variant="primary"
            />
          </View>

          {/* Switch Mode Link */}
          <TouchableOpacity
            style={styles.switchLink}
            onPress={() => {
              setErrorMessage(null);
              setMode(mode === "login" ? "signup" : "login");
            }}
            activeOpacity={0.7}
          >
            <Text style={styles.switchLinkText}>
              {mode === "login" ? t.dontHaveAccount : t.alreadyHaveAccount}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.privacy}>{t.privacyNotice}</Text>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: "#F1F5F9",
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 160, // generous bottom padding prevents keyboard from covering fields
  },
  header: {
    alignItems: "center",
    marginBottom: 20,
  },
  title: {
    fontSize: 42,
    fontWeight: "900",
    color: "#1D4ED8",
    letterSpacing: 1,
  },
  tagline: {
    fontSize: 18,
    color: "#475569",
    marginTop: 4,
    fontWeight: "600",
  },
  toggleWrapper: {
    marginTop: 14,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 22,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    elevation: 4,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: "#F1F5F9",
    borderRadius: 14,
    padding: 4,
    marginBottom: 18,
    gap: 6,
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  tabActive: {
    backgroundColor: "#1D4ED8",
    elevation: 2,
    shadowColor: "#1D4ED8",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
  },
  tabText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#64748B",
  },
  tabTextActive: {
    color: "#FFFFFF",
    fontWeight: "800",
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
    fontSize: 15,
    color: "#B91C1C",
    fontWeight: "600",
    lineHeight: 20,
  },
  buttonWrapper: {
    marginTop: 14,
  },
  switchLink: {
    marginTop: 16,
    paddingVertical: 10,
    alignItems: "center",
  },
  switchLinkText: {
    fontSize: 16,
    fontWeight: "700",
    color: "#1D4ED8",
    textAlign: "center",
  },
  footer: {
    marginTop: 20,
    alignItems: "center",
  },
  privacy: {
    fontSize: 14,
    color: "#64748B",
    textAlign: "center",
  },
});
