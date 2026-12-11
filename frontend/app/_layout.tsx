import React, { useEffect } from "react";
import { Platform } from "react-native";
import { Stack, useRouter } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { LogBox, StatusBar } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { KeyboardProvider } from "react-native-keyboard-controller";
import * as Notifications from "expo-notifications";
import * as Linking from "expo-linking";

import { useIconFonts } from "@/src/hooks/use-icon-fonts";
import ErrorBoundary from "@/src/components/ErrorBoundary";
import { AuthProvider } from "@/src/context/AuthContext";
import { WebGoogleProvider } from "@/src/auth/WebGoogleProvider";
import { CurrencyProvider } from "@/src/context/CurrencyContext";
import { OwnedProvider } from "@/src/context/OwnedContext";
import { LanguageProvider } from "@/src/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { initializeRevenueCat, SubscriptionProvider } from "@/src/lib/revenuecat";
import { RevenueCatIdentity } from "@/src/lib/RevenueCatIdentity";

const queryClient = new QueryClient();
try {
  initializeRevenueCat();
} catch (err) {
  console.warn("RevenueCat unavailable:", err);
}

LogBox.ignoreAllLogs(true);
SplashScreen.preventAutoHideAsync();

// --- Push notification module-scope setup ---
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

if (Platform.OS === "android") {
  Notifications.setNotificationChannelAsync("default", {
    name: "Default",
    importance: Notifications.AndroidImportance.MAX,
    sound: "default",
  });
}

export default function RootLayout() {
  const [loaded, error] = useIconFonts();
  const router = useRouter();

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  useEffect(() => {
    if (Platform.OS === "web") return;

    const handleUrl = (url?: string) => {
      if (!url) return;
      if (url.startsWith("http")) Linking.openURL(url);
      else router.push(url);
    };

    const tapSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = (response.notification.request.content.data || {}) as any;
      handleUrl(data.deeplink || data.action_url);
    });

    Notifications.getLastNotificationResponseAsync().then((response) => {
      if (!response) return;
      const data = (response.notification.request.content.data || {}) as any;
      handleUrl(data.deeplink || data.action_url);
    });

    return () => tapSub.remove();
  }, [router]);

  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: "#0C0C0C" }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <ErrorBoundary>
            <WebGoogleProvider>
              <AuthProvider>
               <QueryClientProvider client={queryClient}>
               <SubscriptionProvider>
               <RevenueCatIdentity>
                <LanguageProvider>
                  <CurrencyProvider>
                    <OwnedProvider>
                      <StatusBar barStyle="light-content" backgroundColor="#0C0C0C" />
                      <Stack
                        screenOptions={{
                          headerShown: false,
                          contentStyle: { backgroundColor: "#0C0C0C" },
                          animation: "fade",
                        }}
                      />
                    </OwnedProvider>
                  </CurrencyProvider>
                </LanguageProvider>
               </RevenueCatIdentity>
               </SubscriptionProvider>
               </QueryClientProvider>
              </AuthProvider>
            </WebGoogleProvider>
          </ErrorBoundary>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}
