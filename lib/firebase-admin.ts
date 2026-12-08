import { readFileSync } from 'node:fs';
import { cert, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app';
import { getMessaging, type Messaging } from 'firebase-admin/messaging';

type RawServiceAccount = {
  project_id?: string;
  client_email?: string;
  private_key?: string;
};

function mapServiceAccount(raw: RawServiceAccount): ServiceAccount | null {
  if (!raw.project_id || !raw.client_email || !raw.private_key) return null;
  return {
    projectId: raw.project_id,
    clientEmail: raw.client_email,
    privateKey: raw.private_key,
  };
}

function loadServiceAccount(): ServiceAccount | null {
  const base64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;
  if (base64) {
    try {
      return mapServiceAccount(
        JSON.parse(Buffer.from(base64, 'base64').toString('utf8')) as RawServiceAccount,
      );
    } catch {
      return null;
    }
  }

  const json = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (json) {
    try {
      return mapServiceAccount(JSON.parse(json) as RawServiceAccount);
    } catch {
      return null;
    }
  }

  if (process.env.NODE_ENV !== 'production') {
    try {
      return mapServiceAccount(
        JSON.parse(readFileSync('.secrets/firebase-service-account.json', 'utf8')) as RawServiceAccount,
      );
    } catch {
      return null;
    }
  }

  return null;
}

export function getFirebaseMessaging(): Messaging | null {
  try {
    if (getApps().length === 0) {
      const serviceAccount = loadServiceAccount();
      if (!serviceAccount) return null;
      initializeApp({
        credential: cert(serviceAccount),
        projectId: serviceAccount.projectId,
      });
    }
    return getMessaging();
  } catch (error) {
    console.warn('Firebase Admin initialisation failed:', error);
    return null;
  }
}
