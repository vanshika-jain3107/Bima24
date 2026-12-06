import React, { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppState, View, ActivityIndicator } from "react-native";
import * as Notifications from "expo-notifications";
import { I18nProvider } from "../src/i18n/index";
import { AuthProvider, useAuth } from "../src/context/AuthContext";
import { flushOutbox } from "../src/lib/sync";
import { initNotificationChannel, syncAllRenewalAlarms } from "../src/lib/alarms";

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

  // Flush outbox & sync 24h renewal alarms on app foreground or login
  const userId = session?.user?.id;
  useEffect(() => {
    if (userId) {
      flushOutbox().catch(() => {});
      syncAllRenewalAlarms(false).catch(() => {});
    }

    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && userId) {
        flushOutbox().catch(() => {});
        syncAllRenewalAlarms(false).catch(() => {});
      }
    });

    return () => {
      subscription.remove();
    };
  }, [userId]);

  // Handle notification responses (tap) and foreground arrivals (auto-speak)
  useEffect(() => {
    initNotificationChannel().catch(() => {});

    const navigateFromNotificationData = (data: Record<string, unknown> | undefined) => {
      if (data && typeof data.type === "string" && data.type.startsWith("due_renewal")) {
        const isTest = data.type === "due_renewal_test";
        router.push(isTest ? "/due?speak=true&test=true" : "/due?speak=true");
      }
    };

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      navigateFromNotificationData(
        response.notification.request.content.data as Record<string, unknown> | undefined
      );
    });

    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      navigateFromNotificationData(
        notification.request.content.data as Record<string, unknown> | undefined
      );
    });

    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) {
          navigateFromNotificationData(
            response.notification.request.content.data as Record<string, unknown> | undefined
          );
        }
      })
      .catch(() => {});

    return () => {
      responseSub.remove();
      receivedSub.remove();
    };
  }, [router]);

  const inAuthGroup = segments[0] === "login";

  if (loading || (!session && !inAuthGroup)) {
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
              <Stack.Screen name="search" options={{ title: "All Policies / सारी पॉलिसियां" }} />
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
