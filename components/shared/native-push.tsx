'use client';

import { useEffect } from 'react';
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
