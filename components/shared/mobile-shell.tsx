'use client';

import { useEffect } from 'react';

/**
 * Native-only shell polish: status bar color, branded splash and Android back
 * button handling. Runs as a no-op in the browser/TWA.
 */
export function MobileShell() {
  useEffect(() => {
    let removeBack: (() => void) | undefined;
    let cancelled = false;

    const setup = async () => {
      try {
        const { Capacitor } = await import('@capacitor/core');
        if (!Capacitor.isNativePlatform()) return;

        document.documentElement.classList.add('capacitor-native');

        const { StatusBar, Style } = await import('@capacitor/status-bar');
        await StatusBar.setStyle({ style: Style.Dark });
        await StatusBar.setBackgroundColor({ color: '#0b1020' });

        const { App } = await import('@capacitor/app');
        const listener = await App.addListener('backButton', ({ canGoBack }) => {
          if (canGoBack || window.history.length > 1) {
            window.history.back();
          } else {
            void App.minimizeApp();
          }
        });
        if (cancelled) {
          void listener.remove();
        } else {
          removeBack = () => void listener.remove();
        }

        const { SplashScreen } = await import('@capacitor/splash-screen');
        // Keep the branded splash until React has mounted and painted.
        setTimeout(() => {
          void SplashScreen.hide().catch(() => undefined);
        }, 600);
      } catch {
        // Native plugins are optional; the web app keeps working.
      }
    };

    void setup();

    return () => {
      cancelled = true;
      removeBack?.();
    };
  }, []);

  return null;
}
