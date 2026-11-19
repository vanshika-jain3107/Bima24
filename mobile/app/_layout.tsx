import React, { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppState, View, ActivityIndicator } from "react-native";
import * as Notifications from "expo-notifications";
import { I18nProvider } from "../src/i18n/index.js";
import { AuthProvider, useAuth } from "../src/context/AuthContext.js";
import { flushOutbox } from "../src/lib/sync.js";
import { initNotificationChannel } from "../src/lib/alarms.js";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 1000 * 60 * 2, // 2 minutes
    },
  },
});

function NavigationGate({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;

    const inAuthGroup = segments[0] === "login";

    if (!session && !inAuthGroup) {
      router.replace("/login");
    } else if (session && inAuthGroup) {
      router.replace("/");
    }
  }, [session, loading, segments, router]);

  // Flush outbox on app foreground or mount
  useEffect(() => {
    if (session) {
      flushOutbox().catch(() => {});
    }

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && session) {
        flushOutbox().catch(() => {});
      }
    });

    return () => {
      subscription.remove();
    };
  }, [session]);

  // Handle notification responses (e.g. user tapped renewal alarm)
  useEffect(() => {
    initNotificationChannel().catch(() => {});

    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data;
      if (data && typeof data.type === "string" && data.type.startsWith("due_renewal")) {
        router.push("/due?speak=true");
      }
    });

    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) {
          const data = response.notification.request.content.data;
          if (data && typeof data.type === "string" && data.type.startsWith("due_renewal")) {
            router.push("/due?speak=true");
          }
        }
      })
      .catch(() => {});

    return () => {
      sub.remove();
    };
  }, [router]);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "#F8FAFC" }}>
        <ActivityIndicator size="large" color="#1D4ED8" />
      </View>
    );
  }

  return <>{children}</>;
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AuthProvider>
          <NavigationGate>
            <Stack
              screenOptions={{
                headerStyle: { backgroundColor: "#1D4ED8" },
                headerTintColor: "#FFFFFF",
                headerTitleStyle: { fontSize: 20, fontWeight: "700" },
                contentStyle: { backgroundColor: "#F8FAFC" },
              }}
            >
              <Stack.Screen name="index" options={{ title: "Bima24" }} />
              <Stack.Screen name="login" options={{ title: "Bima24 — Login", headerShown: false }} />
              <Stack.Screen name="add/index" options={{ title: "Add Policy / पॉलिसी जोड़ें" }} />
              <Stack.Screen name="add/review" options={{ title: "Review / समीक्षा" }} />
              <Stack.Screen name="search" options={{ title: "Search Policies / खोजें" }} />
              <Stack.Screen name="due" options={{ title: "Due Renewals / रिन्यूअल" }} />
              <Stack.Screen name="battery-guide" options={{ title: "Battery & Alarm Settings" }} />
              <Stack.Screen name="policy/[id]" options={{ title: "Policy Details" }} />
            </Stack>
          </NavigationGate>
        </AuthProvider>
      </I18nProvider>
    </QueryClientProvider>
  );
}
