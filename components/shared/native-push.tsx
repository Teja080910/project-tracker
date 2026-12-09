'use client';

import { useEffect } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth-context';
import { platform } from '@/lib/platform/client';

/**
 * Registers the native Android push token with the tracker. Web push is
 * handled by PushPrompt/browser APIs; this only runs inside Capacitor.
 */
export function NativePush() {
  const { profile } = useAuth();

  useEffect(() => {
    if (!profile) return;

    let cancelled = false;
    const removers: Array<() => void> = [];

    const setup = async () => {
      try {
        const { Capacitor } = await import('@capacitor/core');
        if (!Capacitor.isNativePlatform()) return;

        const { PushNotifications } = await import('@capacitor/push-notifications');
        const permission = await PushNotifications.requestPermissions();
        if (permission.receive !== 'granted') return;

        const { LocalNotifications } = await import('@capacitor/local-notifications');
        try {
          await LocalNotifications.createChannel({
            id: 'tracker-v2',
            name: 'Tracker notifications',
            description: 'Assignments, comments and status changes',
            importance: 5,
            visibility: 1,
            vibration: true,
            lights: true,
            lightColor: '#60a5fa',
            sound: 'tracker_notification.mp3',
          });
        } catch {
          // iOS or an older Android version.
        }

        removers.push(
          (await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
            const link = event.notification?.extra?.link;
            if (typeof link === 'string' && link.startsWith('/')) {
              window.location.assign(link);
            }
          })).remove,
        );

        removers.push(
          (await PushNotifications.addListener('registration', async ({ value }) => {
            if (!value) return;
            await platform.from('push_subscriptions').upsert({
              user_id: profile.id,
              endpoint: `fcm:${value}`,
              p256dh: '',
              auth: '',
              user_agent: 'capacitor-android',
            });
          })).remove,
        );

        removers.push(
          (await PushNotifications.addListener('registrationError', (error) => {
            console.warn('Native push registration failed:', error);
          })).remove,
        );

        removers.push(
          (await PushNotifications.addListener('pushNotificationReceived', async (notification) => {
            const title = notification.title ?? 'Notification';
            const body = notification.body ?? '';
            const link = notification.data?.link;
            try {
              await LocalNotifications.schedule({
                notifications: [
                  {
                    id: Math.floor(Date.now() / 1000) % 2147483647,
                    title,
                    body,
                    channelId: 'tracker-v2',
                    smallIcon: 'ic_stat_notify',
                    iconColor: '#60a5fa',
                    extra: { link },
                  },
                ],
              });
            } catch {
              toast(title, { description: body });
            }
          })).remove,
        );

        removers.push(
          (await PushNotifications.addListener('pushNotificationActionPerformed', (event) => {
            const link = event.notification?.data?.link;
            if (typeof link === 'string' && link.startsWith('/')) {
              window.location.assign(link);
            }
          })).remove,
        );

        if (!cancelled) {
          await PushNotifications.register();
        }
      } catch (error) {
        console.warn('Native push setup failed:', error);
      }
    };

    void setup();

    return () => {
      cancelled = true;
      for (const remove of removers) remove();
    };
  }, [profile]);

  return null;
}
