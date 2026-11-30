import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import {
  clearIndexedDbPersistence,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentSingleTabManager,
  terminate,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'puneetgupta11459282@gmail.com';

const app: FirebaseApp = getApps().some((a) => a.name === '[DEFAULT]')
  ? getApp()
  : initializeApp(firebaseConfig);

const appCheckSiteKey =
  (import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined) || firebaseConfig.recaptchaSiteKey;

if (typeof window !== 'undefined' && appCheckSiteKey) {
  try {
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true,
    });
  } catch {
    // App Check already initialized or unavailable in test environment
  }
}

function createFirestoreInstance(firebaseApp: FirebaseApp): Firestore {
  const hasIndexedDb = typeof indexedDB !== 'undefined';
  try {
    return initializeFirestore(
      firebaseApp,
      {
        localCache: hasIndexedDb
          ? persistentLocalCache({
              tabManager: persistentSingleTabManager({ forceOwnership: true }),
            })
          : memoryLocalCache(),
      },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
  }
}

export let db: Firestore = createFirestoreInstance(app);
export const auth: Auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export function getSecondaryAuth(): Auth {
  const existing = getApps().find((a) => a.name === 'admin-provisioner');
  const secApp = existing ?? initializeApp(firebaseConfig, 'admin-provisioner');
  return getAuth(secApp);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  // Never embed raw email addresses or provider PII inside thrown Errors or console logs
  const safeErrInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
    },
  };
  console.error('Firestore Error: ', JSON.stringify(safeErrInfo));
  throw new Error(JSON.stringify(safeErrInfo));
}

export async function clearLocalUserCaches(options?: { purgeIndexedDb?: boolean }): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('kvl_')) {
        if (key !== 'kvl_language_pref') {
          keysToRemove.push(key);
        }
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore localStorage errors
  }

  // Clear browser Service Worker caches so shared-device sessions cannot read prior responses
  if (typeof caches !== 'undefined') {
    try {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => !name.includes('google-fonts') && !name.includes('gstatic-fonts'))
          .map((name) => caches.delete(name)),
      );
    } catch {
      // ignore Cache API errors
    }
  }

  // Terminate and wipe Firestore IndexedDB persistence when logging out on shared devices
  if (options?.purgeIndexedDb && typeof indexedDB !== 'undefined') {
    try {
      await terminate(db);
      await clearIndexedDbPersistence(db);
      // Recreate clean Firestore instance so subsequent logins in the same tab work without reload
      db = createFirestoreInstance(app);
    } catch {
      // ignore if persistence wasn't active (e.g., jsdom tests)
    }
  }
}

export async function testConnection(): Promise<void> {
  try {
    if (typeof window === 'undefined' || !navigator.onLine) return;
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
