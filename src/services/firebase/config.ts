import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, type Firestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, type Functions } from 'firebase/functions';

export interface FirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
}

export function getFirebaseEnvConfig(): FirebaseEnvConfig {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? '',
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '',
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ?? '',
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? '',
    appId: import.meta.env.VITE_FIREBASE_APP_ID ?? '',
  };
}

export function isFirebaseConfigured(): boolean {
  const cfg = getFirebaseEnvConfig();
  const useEmulators = import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true';
  if (useEmulators && cfg.projectId) {
    return true;
  }
  return Boolean(cfg.apiKey && cfg.authDomain && cfg.projectId && cfg.appId);
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedFunctions: Functions | null = null;
let emulatorsConnected = false;

export function getFirebaseServices(): {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  functions: Functions;
} | null {
  if (!isFirebaseConfigured()) {
    return null;
  }

  if (!cachedApp) {
    const cfg = getFirebaseEnvConfig();
    const effectiveConfig =
      import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true'
        ? {
            apiKey: cfg.apiKey || 'demo-judgeboard-api-key',
            authDomain: cfg.authDomain || `${cfg.projectId}.firebaseapp.com`,
            projectId: cfg.projectId,
            storageBucket: cfg.storageBucket || `${cfg.projectId}.appspot.com`,
            messagingSenderId: cfg.messagingSenderId || '000000000000',
            appId: cfg.appId || '1:000000000000:web:judgeboard',
          }
        : cfg;

    cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(effectiveConfig);
    cachedAuth = getAuth(cachedApp);
    cachedDb = getFirestore(cachedApp);
    cachedFunctions = getFunctions(cachedApp, 'us-central1');

    if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true' && !emulatorsConnected) {
      const authHost = import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_HOST || '127.0.0.1:9099';
      const firestoreHostRaw =
        import.meta.env.VITE_FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
      const [fsHost, fsPortStr] = firestoreHostRaw.split(':');
      const fsPort = Number(fsPortStr) || 8080;

      const fnOrigin = import.meta.env.VITE_FUNCTIONS_EMULATOR_ORIGIN || 'http://127.0.0.1:5001';
      const fnUrl = new URL(fnOrigin);

      connectAuthEmulator(cachedAuth, `http://${authHost}`, { disableWarnings: true });
      connectFirestoreEmulator(cachedDb, fsHost, fsPort);
      connectFunctionsEmulator(cachedFunctions, fnUrl.hostname, Number(fnUrl.port) || 5001);
      emulatorsConnected = true;
    }
  }

  return {
    app: cachedApp,
    auth: cachedAuth!,
    db: cachedDb!,
    functions: cachedFunctions!,
  };
}

export function getPublicApiBaseUrl(): string {
  const override = import.meta.env.VITE_PUBLIC_API_BASE_URL;
  if (override) {
    return override.replace(/\/+$/, '');
  }

  if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
    const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-judgeboard';
    const fnOrigin = (
      import.meta.env.VITE_FUNCTIONS_EMULATOR_ORIGIN || 'http://127.0.0.1:5001'
    ).replace(/\/+$/, '');
    return `${fnOrigin}/${projectId}/us-central1/publicApi/api/v1`;
  }

  if (typeof window !== 'undefined') {
    return `${window.location.origin}/api/v1`;
  }

  return '/api/v1';
}
