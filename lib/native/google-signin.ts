'use client';

import { registerPlugin } from '@capacitor/core';

export interface GoogleSignInPlugin {
  signIn(): Promise<{ idToken: string }>;
}

export const GoogleSignIn = registerPlugin<GoogleSignInPlugin>('GoogleSignIn');
