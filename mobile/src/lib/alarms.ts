import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { Policy } from "./schemas/policy.js";
import { log } from "./logger.js";

export const RENEWAL_CHANNEL_ID = "renewal-alarms";

// Set notification handler for foreground presentation
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function initNotificationChannel(): Promise<void> {
  if (Platform.OS === "android") {
    try {
      await Notifications.setNotificationChannelAsync(RENEWAL_CHANNEL_ID, {
        name: "पॉलिसी रिन्यूअल अलार्म",
        description: "कल रिन्यू होने वाली पॉलिसियों के लिए अलार्म व रिमाइंडर",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 500, 250, 500],
        lightColor: "#1D4ED8",
        sound: "default",
        enableVibrate: true,
        enableLights: true,
        showBadge: true,
      });
    } catch (err) {
      log.warn("Failed to set notification channel", { err });
    }
  }
}

export async function requestAlarmPermissions(): Promise<boolean> {
  try {
    const settings = await Notifications.getPermissionsAsync();
    let granted =
      settings.granted ||
      settings.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;

    if (!granted) {
      const res = await Notifications.requestPermissionsAsync({
        ios: {
          allowAlert: true,
          allowBadge: true,
          allowSound: true,
        },
      });
      granted = res.granted;
    }
    return granted;
  } catch (err) {
    log.error("Failed to request alarm permissions", err);
    return false;
  }
}

/**
 * Schedule renewal alarms for active policies.
 * Alarms are set for 1 day before the policy renewal date at alertTimeStr (default 09:00).
 */
export async function scheduleRenewalAlarms(
  policies: Policy[],
  alertTimeStr: string = "09:00"
): Promise<number> {
  try {
    await initNotificationChannel();
    const hasPermission = await requestAlarmPermissions();
    if (!hasPermission) {
      log.warn("Notification permission not granted, cannot schedule renewal alarms");
      return 0;
    }

    // 1. Cancel existing scheduled renewal alarms to avoid duplicates
    try {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      for (const item of scheduled) {
        if (
          item.identifier.startsWith("bima24_renewal_") ||
          (item.content.data && (item.content.data as { type?: string }).type === "due_renewal")
        ) {
          await Notifications.cancelScheduledNotificationAsync(item.identifier);
        }
      }
    } catch (e) {
      log.warn("Error clearing previous renewal notifications", { e });
    }

    // 2. Group active policies by renewalDate
    const grouped = new Map<string, Policy[]>();
    for (const policy of policies) {
      if (policy.status === "active" && policy.renewalDate) {
        const list = grouped.get(policy.renewalDate) || [];
        list.push(policy);
        grouped.set(policy.renewalDate, list);
      }
    }

    const [hourStr, minStr] = alertTimeStr.split(":");
    const hour = parseInt(hourStr || "9", 10);
    const minute = parseInt(minStr || "0", 10);
    let scheduledCount = 0;

    for (const [renewalDate, items] of grouped.entries()) {
      const parts = renewalDate.split("-").map(Number);
      if (parts.length !== 3) continue;
      const [y, m, d] = parts;

      // Renewal date at alertTime
      const renDate = new Date(y, m - 1, d, hour, minute, 0, 0);
      // 1 day before renewal:
      const triggerDate = new Date(renDate.getTime() - 24 * 60 * 60 * 1000);

      // Only schedule if trigger date is in the future
      if (triggerDate.getTime() > Date.now()) {
        const count = items.length;
        const identifier = `bima24_renewal_${renewalDate}`;

        await Notifications.scheduleNotificationAsync({
          identifier,
          content: {
            title: `Bima24 — कल पॉलिसी रिन्यूअल (${count})`,
            body: `${count} पॉलिसी कल रिन्यू होनी हैं। सुनने और देखने के लिए तुरंत टैप करें।`,
            data: {
              type: "due_renewal",
              renewalDate,
              count,
            },
            sound: "default",
            priority: Notifications.AndroidNotificationPriority.MAX,
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: triggerDate,
            channelId: RENEWAL_CHANNEL_ID,
          },
        });
        scheduledCount++;
      }
    }

    log.info(`Scheduled ${scheduledCount} renewal alarm notifications`);
    return scheduledCount;
  } catch (err) {
    log.error("Failed to schedule renewal alarms", err);
    return 0;
  }
}

/**
 * Snooze a renewal reminder by 1 hour (3600 seconds).
 * Up to 3 snooze iterations allowed.
 */
export async function snoozeRenewalAlarm(count: number, repeatIndex: number = 1): Promise<boolean> {
  try {
    if (repeatIndex > 3) {
      log.info("Max snooze limit (3) reached; will not reschedule snooze");
      return false;
    }
    await initNotificationChannel();

    await Notifications.scheduleNotificationAsync({
      identifier: `bima24_snooze_${Date.now()}`,
      content: {
        title: `Bima24 — रिन्यूअल रिमाइंडर (स्नूज़ ${repeatIndex}/3)`,
        body: `${count} पॉलिसी कल रिन्यू होनी हैं। सुनने और देखने के लिए टैप करें।`,
        data: {
          type: "due_renewal_snooze",
          count,
          repeatIndex: repeatIndex + 1,
        },
        sound: "default",
        priority: Notifications.AndroidNotificationPriority.MAX,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 3600, // 1 hour
        repeats: false,
        channelId: RENEWAL_CHANNEL_ID,
      },
    });
    return true;
  } catch (err) {
    log.error("Failed to schedule snooze alarm", err);
    return false;
  }
}

/**
 * Immediate test alarm that fires 10 seconds from now.
 */
export async function testAlarmIn10Seconds(): Promise<boolean> {
  try {
    await initNotificationChannel();
    const hasPermission = await requestAlarmPermissions();
    if (!hasPermission) return false;

    await Notifications.scheduleNotificationAsync({
      identifier: `bima24_test_${Date.now()}`,
      content: {
        title: "Bima24 — टेस्ट अलार्म 🔔",
        body: "अलार्म काम कर रहा है! रिन्यूअल लिस्ट सुनने के लिए तुरंत टैप करें।",
        data: {
          type: "due_renewal_test",
          count: 1,
        },
        sound: "default",
        priority: Notifications.AndroidNotificationPriority.MAX,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 10,
        repeats: false,
        channelId: RENEWAL_CHANNEL_ID,
      },
    });
    return true;
  } catch (err) {
    log.error("Failed to schedule test alarm", err);
    return false;
  }
}

export async function cancelRenewalAlarmForDate(dateStr: string): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(`bima24_renewal_${dateStr}`);
  } catch (err) {
    log.error("Failed to cancel alarm for date", { dateStr, err });
  }
}
