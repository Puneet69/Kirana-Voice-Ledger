import {
  createUserWithEmailAndPassword,
  deleteUser,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  clearLocalUserCaches,
  db,
  getSecondaryAuth,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import type {
  AdminAuditLog,
  Customer,
  CustomerInvite,
  CustomerStoreLink,
  LanguageCode,
  PaymentMode,
  Store,
  Transaction,
  TransactionType,
  UserProfile,
} from '../types/ledger';

// ---------------------------------------------------------------------------
// Timestamp, Money Bounds & CSPRNG ID Helpers
// ---------------------------------------------------------------------------

const MAX_MONEY_AMOUNT = 10_000_000;

function toIsoString(value: unknown, fallback = new Date().toISOString()): string {
  if (!value) return fallback;
  if (typeof value === 'string') return value;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof (value as { toDate?: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return fallback;
}

function clampMoney(value: number, min = 0, max = MAX_MONEY_AMOUNT): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value * 100) / 100));
}

function randomFromAlphabet(alphabet: string, length: number): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet.charAt(bytes[i] % alphabet.length);
  }
  return out;
}

export function createFirestoreId(prefix: string): string {
  const rand = randomFromAlphabet('abcdefghijklmnopqrstuvwxyz0123456789', 8);
  return `${prefix}-${Date.now()}-${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function generateInviteCode(storeName: string): string {
  const cleanPrefix = storeName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4)
    .padEnd(3, 'K');
  const suffix = randomFromAlphabet('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 10);
  return `${cleanPrefix}-${suffix}`;
}

function maskPhoneForInvite(phone: string): string {
  const clean = phone.trim().replace(/\s+/g, '');
  if (!clean) return '';
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`.slice(0, 20);
}

export function validatePasswordStrength(password: string): void {
  if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    const err = new Error(
      'Password must be at least 8 characters and include both letters and numbers.',
    );
    (err as { code?: string }).code = 'auth/weak-password';
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Client-Side Login Rate Limiting (Brute-Force Protection)
// ---------------------------------------------------------------------------

const LOGIN_RATE_KEY = 'kvl_auth_ratelimit_v1';

interface RateLimitState {
  failures: number;
  lockedUntilMs: number;
}

export function getLoginRateLimitStatus(): {
  blocked: boolean;
  remainingSeconds: number;
  failures: number;
} {
  try {
    const raw = window.localStorage.getItem(LOGIN_RATE_KEY);
    if (!raw) return { blocked: false, remainingSeconds: 0, failures: 0 };
    const parsed = JSON.parse(raw) as RateLimitState;
    const now = Date.now();
    if (parsed.lockedUntilMs && parsed.lockedUntilMs > now) {
      return {
        blocked: true,
        remainingSeconds: Math.ceil((parsed.lockedUntilMs - now) / 1000),
        failures: parsed.failures ?? 0,
      };
    }
    return { blocked: false, remainingSeconds: 0, failures: parsed.failures ?? 0 };
  } catch {
    return { blocked: false, remainingSeconds: 0, failures: 0 };
  }
}

function recordLoginFailure(): void {
  try {
    const raw = window.localStorage.getItem(LOGIN_RATE_KEY);
    const prev: RateLimitState = raw ? JSON.parse(raw) : { failures: 0, lockedUntilMs: 0 };
    const failures = (prev.failures ?? 0) + 1;
    let lockedUntilMs = 0;
    if (failures >= 5) {
      // Exponential backoff starting at 30s, capped at 5 minutes
      const penaltySec = Math.min(300, 30 * Math.pow(2, failures - 5));
      lockedUntilMs = Date.now() + penaltySec * 1000;
    }
    window.localStorage.setItem(LOGIN_RATE_KEY, JSON.stringify({ failures, lockedUntilMs }));
  } catch {
    // ignore storage errors
  }
}

function resetLoginRateLimit(): void {
  try {
    window.localStorage.removeItem(LOGIN_RATE_KEY);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Document Mappers
// ---------------------------------------------------------------------------

function mapUserProfile(id: string, data: Record<string, unknown>): UserProfile {
  return {
    uid: String(data.uid ?? id),
    email: String(data.email ?? ''),
    displayName: String(data.displayName ?? 'User'),
    role: (data.role as UserProfile['role']) ?? 'shopkeeper',
    status: (data.status as UserProfile['status']) ?? 'pending',
    phone: typeof data.phone === 'string' ? data.phone : '',
    approvedBy: typeof data.approvedBy === 'string' ? data.approvedBy : null,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapAuditLog(id: string, data: Record<string, unknown>): AdminAuditLog {
  return {
    id: String(data.id ?? id),
    action: (data.action as AdminAuditLog['action']) ?? 'register_shopkeeper',
    targetUid: String(data.targetUid ?? ''),
    targetEmail: String(data.targetEmail ?? ''),
    actorUid: String(data.actorUid ?? ''),
    actorEmail: String(data.actorEmail ?? ''),
    details: String(data.details ?? ''),
    createdAt: toIsoString(data.createdAt),
  };
}

function mapStore(id: string, data: Record<string, unknown>): Store {
  return {
    id: String(data.id ?? id),
    storeId: String(data.storeId ?? id),
    ownerId: String(data.ownerId ?? ''),
    name: String(data.name ?? 'Kirana Store'),
    address: typeof data.address === 'string' ? data.address : '',
    phone: typeof data.phone === 'string' ? data.phone : '',
    defaultLanguage: (data.defaultLanguage as LanguageCode) ?? 'hi',
    archived: Boolean(data.archived),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapCustomer(id: string, data: Record<string, unknown>): Customer {
  return {
    id: String(data.id ?? id),
    storeId: String(data.storeId ?? ''),
    ownerId: String(data.ownerId ?? ''),
    storeName: String(data.storeName ?? 'Kirana Store'),
    name: String(data.name ?? 'Customer'),
    phone: typeof data.phone === 'string' ? data.phone : '',
    aliases: Array.isArray(data.aliases) ? data.aliases.map(String) : [],
    creditLimit: typeof data.creditLimit === 'number' ? data.creditLimit : 5000,
    preferredLanguage: (data.preferredLanguage as LanguageCode) ?? 'hi',
    archived: Boolean(data.archived),
    lastReminderAt: typeof data.lastReminderAt === 'string' ? data.lastReminderAt : null,
    linkedUserId: typeof data.linkedUserId === 'string' ? data.linkedUserId : null,
    inviteCode: typeof data.inviteCode === 'string' ? data.inviteCode : null,
    consentAccepted: Boolean(data.consentAccepted),
    consentAt: typeof data.consentAt === 'string' ? data.consentAt : null,
    cachedBalance: typeof data.cachedBalance === 'number' ? data.cachedBalance : 0,
    cachedTotalCredit: typeof data.cachedTotalCredit === 'number' ? data.cachedTotalCredit : 0,
    cachedTotalPayment: typeof data.cachedTotalPayment === 'number' ? data.cachedTotalPayment : 0,
    createdAt: toIsoString(data.createdAt),
  };
}

function mapTransaction(id: string, data: Record<string, unknown>): Transaction {
  return {
    id: String(data.id ?? id),
    storeId: String(data.storeId ?? ''),
    ownerId: String(data.ownerId ?? ''),
    customerId: String(data.customerId ?? ''),
    linkedCustomerUid: typeof data.linkedCustomerUid === 'string' ? data.linkedCustomerUid : null,
    type: (data.type as TransactionType) ?? 'credit',
    amount: typeof data.amount === 'number' ? data.amount : 0,
    timestamp: String(data.timestamp ?? toIsoString(data.createdAt)),
    createdAt: toIsoString(data.createdAt),
    mode: (data.mode as PaymentMode) ?? 'other',
    description: typeof data.description === 'string' ? data.description : '',
    promiseDate: typeof data.promiseDate === 'string' ? data.promiseDate : null,
    status: (data.status as Transaction['status']) ?? 'active',
    isReversal: Boolean(data.isReversal),
    reversalOf: typeof data.reversalOf === 'string' ? data.reversalOf : null,
    reversalReason: typeof data.reversalReason === 'string' ? data.reversalReason : null,
  };
}

function mapInvite(id: string, data: Record<string, unknown>): CustomerInvite {
  return {
    code: String(data.code ?? id),
    storeId: String(data.storeId ?? ''),
    storeName: String(data.storeName ?? ''),
    customerId: String(data.customerId ?? ''),
    customerName: String(data.customerName ?? ''),
    ownerId: String(data.ownerId ?? ''),
    phone: typeof data.phone === 'string' ? data.phone : '',
    status: (data.status as CustomerInvite['status']) ?? 'open',
    redeemedBy: typeof data.redeemedBy === 'string' ? data.redeemedBy : null,
    expiresAt: data.expiresAt ? toIsoString(data.expiresAt) : null,
    consentAccepted: Boolean(data.consentAccepted),
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

function mapStoreLink(id: string, data: Record<string, unknown>): CustomerStoreLink {
  return {
    id: String(data.id ?? id),
    userId: String(data.userId ?? ''),
    storeId: String(data.storeId ?? ''),
    storeName: String(data.storeName ?? ''),
    customerId: String(data.customerId ?? ''),
    inviteCode: String(data.inviteCode ?? ''),
    createdAt: toIsoString(data.createdAt),
  };
}

// ---------------------------------------------------------------------------
// Pending Registration Metadata (for Email Verification continuity)
// ---------------------------------------------------------------------------

const PENDING_REG_KEY = 'kvl_pending_reg_v1';

interface PendingRegistration {
  role: 'shopkeeper' | 'customer' | 'admin';
  displayName: string;
  phone: string;
  inviteCode?: string;
  consentAccepted?: boolean;
}

function savePendingRegistration(info: PendingRegistration): void {
  try {
    window.localStorage.setItem(PENDING_REG_KEY, JSON.stringify(info));
  } catch {
    // ignore
  }
}

export function getPendingRegistration(): PendingRegistration | null {
  try {
    const raw = window.localStorage.getItem(PENDING_REG_KEY);
    return raw ? (JSON.parse(raw) as PendingRegistration) : null;
  } catch {
    return null;
  }
}

export function clearPendingRegistration(): void {
  try {
    window.localStorage.removeItem(PENDING_REG_KEY);
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------------------
// Auth & Profile Lifecycle
// ---------------------------------------------------------------------------

export function formatFirebaseAuthError(error: unknown, isEn = true): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const hay = `${code} ${msg}`.toLowerCase();

  if (hay.includes('auth/operation-not-allowed')) {
    return isEn
      ? 'Email/Password sign-in is not enabled yet in Firebase Console (project: linen-bazaar-ndrm3). Enable Authentication → Sign-in method → Email/Password in Firebase Console, or use "Sign in with Google" below.'
      : 'Firebase Console (linen-bazaar-ndrm3) में अभी Email/Password लॉगिन चालू नहीं है। कृपया Authentication → Sign-in method में Email/Password चालू करें, या नीचे "Google से लॉगिन" का उपयोग करें।';
  }
  if (
    hay.includes('auth/invalid-credential') ||
    hay.includes('auth/wrong-password') ||
    hay.includes('auth/user-not-found')
  ) {
    return isEn
      ? 'Incorrect email or password. Check your details or reset your password.'
      : 'ईमेल या पासवर्ड गलत है। कृपया जाँचें या पासवर्ड रीसेट करें।';
  }
  if (hay.includes('auth/email-already-in-use')) {
    return isEn
      ? 'Could not complete registration with this email. If you already have an account, please sign in or reset your password.'
      : 'इस ईमेल से पंजीकरण पूरा नहीं हो सका। यदि खाता पहले से बना है, तो कृपया लॉगिन करें या पासवर्ड रीसेट करें।';
  }
  if (hay.includes('auth/weak-password')) {
    return isEn
      ? 'Password is too weak. Use at least 8 characters with both letters and numbers.'
      : 'पासवर्ड कमज़ोर है। कम से कम 8 अक्षर और अंक दोनों मिलाकर डालें।';
  }
  if (hay.includes('auth/invalid-email')) {
    return isEn
      ? 'Please enter a valid email address.'
      : 'कृपया सही ईमेल पता लिखें।';
  }
  if (hay.includes('auth/too-many-requests')) {
    return isEn
      ? 'Too many attempts. Please wait a few minutes and try again.'
      : 'बहुत ज़्यादा प्रयास हुए। कृपया कुछ मिनट बाद फिर कोशिश करें।';
  }
  if (hay.includes('auth/popup-closed-by-user') || hay.includes('auth/cancelled-popup-request')) {
    return isEn
      ? 'Google sign-in popup was closed before completing.'
      : 'Google लॉगिन पूरा होने से पहले बंद कर दिया गया।';
  }
  if (hay.includes('auth/popup-blocked')) {
    return isEn
      ? 'Popup was blocked by the browser. Please allow popups and try again.'
      : 'ब्राउज़र ने पॉपअप रोक दिया है। कृपया पॉपअप की अनुमति देकर दोबारा प्रयास करें।';
  }
  if (hay.includes('auth/account-exists-with-different-credential')) {
    return isEn
      ? 'An account already exists with this email using a different sign-in method. Sign in with Email/Password first, or reset your password.'
      : 'इस ईमेल से पहले से एक खाता दूसरे लॉगिन तरीके से बना है। कृपया ईमेल/पासवर्ड से लॉगिन करें।';
  }
  if (hay.includes('auth/internal-error')) {
    return isEn
      ? 'Firebase Auth internal error. Please ensure Google Sign-In is enabled in Firebase Console (Authentication → Sign-in method → Google) and your current app domain is added under Authorized domains.'
      : 'Firebase Auth आंतरिक त्रुटि। कृपया सुनिश्चित करें कि Firebase Console में Google Sign-In चालू है और आपका डोमेन Authorized domains में जुड़ा है।';
  }
  if (hay.includes('auth/unauthorized-domain')) {
    return isEn
      ? 'This domain is not authorized in Firebase Auth settings yet. Add it under Authentication → Settings → Authorized domains.'
      : 'यह डोमेन Firebase Auth में अधिकृत नहीं है। कृपया Authentication → Settings → Authorized domains में जोड़ें।';
  }
  if (hay.includes('auth/network-request-failed')) {
    return isEn
      ? 'Network error while contacting Firebase Authentication. Check your internet connection.'
      : 'इंटरनेट कनेक्शन की समस्या के कारण लॉगिन नहीं हो सका। कृपया नेटवर्क जाँचें।';
  }

  return msg || (isEn ? 'Authentication failed.' : 'लॉगिन असफल रहा।');
}

export async function signInWithEmail(
  email: string,
  password: string,
  roleTab?: 'shopkeeper' | 'customer' | 'admin',
): Promise<User> {
  const rate = getLoginRateLimitStatus();
  if (rate.blocked) {
    throw new Error(`Too many login attempts. Please wait ${rate.remainingSeconds}s and try again.`);
  }
  let wroteHint = false;
  if (roleTab && !getPendingRegistration()) {
    savePendingRegistration({
      role: roleTab,
      displayName: '',
      phone: '',
    });
    wroteHint = true;
  }
  try {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    resetLoginRateLimit();
    return cred.user;
  } catch (error) {
    if (wroteHint) {
      clearPendingRegistration();
    }
    recordLoginFailure();
    throw error;
  }
}

export async function signInWithGoogleRole(options?: {
  roleTab?: 'shopkeeper' | 'customer' | 'admin';
  mode?: 'login' | 'register';
  displayName?: string;
  phone?: string;
  inviteCode?: string;
  consentAccepted?: boolean;
}): Promise<User> {
  const roleTab = options?.roleTab;
  let savedPending = false;

  if (roleTab === 'admin') {
    savePendingRegistration({
      role: 'admin',
      displayName: '',
      phone: '',
    });
    savedPending = true;
  } else if (roleTab === 'customer') {
    const cleanCode = (options?.inviteCode ?? '').trim().toUpperCase();
    if (options?.mode === 'register') {
      if (!options.consentAccepted) {
        throw new Error('Consent under DPDP Act 2023 is required to create a customer account.');
      }
      if (cleanCode.length < 6) {
        throw new Error('Please enter a valid invite code from your kirana store.');
      }
    }
    savePendingRegistration({
      role: 'customer',
      displayName: (options?.displayName ?? '').trim(),
      phone: (options?.phone ?? '').trim(),
      inviteCode: cleanCode || undefined,
      consentAccepted: Boolean(options?.consentAccepted),
    });
    savedPending = true;
  } else if (roleTab === 'shopkeeper') {
    savePendingRegistration({
      role: 'shopkeeper',
      displayName: (options?.displayName ?? '').trim(),
      phone: (options?.phone ?? '').trim(),
    });
    savedPending = true;
  }

  try {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    resetLoginRateLimit();
    return cred.user;
  } catch (error) {
    if (savedPending) {
      clearPendingRegistration();
    }
    throw error;
  }
}

export async function signUpShopkeeper(input: {
  email: string;
  password: string;
  displayName: string;
  phone?: string;
}): Promise<User> {
  validatePasswordStrength(input.password);
  savePendingRegistration({
    role: 'shopkeeper',
    displayName: input.displayName.trim(),
    phone: (input.phone ?? '').trim(),
  });
  try {
    const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
    await updateProfile(cred.user, { displayName: input.displayName.trim() });
    await sendEmailVerification(cred.user);
    return cred.user;
  } catch (error) {
    clearPendingRegistration();
    throw error;
  }
}

export async function signUpCustomerWithInvite(input: {
  email: string;
  password: string;
  displayName: string;
  phone?: string;
  inviteCode: string;
  consentAccepted: boolean;
}): Promise<User> {
  if (!input.consentAccepted) {
    throw new Error('Consent under DPDP Act 2023 is required to create a customer account.');
  }
  const cleanCode = input.inviteCode.trim().toUpperCase();
  if (cleanCode.length < 6) {
    throw new Error('Please enter a valid invite code from your kirana store.');
  }
  validatePasswordStrength(input.password);

  savePendingRegistration({
    role: 'customer',
    displayName: input.displayName.trim(),
    phone: (input.phone ?? '').trim(),
    inviteCode: cleanCode,
    consentAccepted: true,
  });
  try {
    const cred = await createUserWithEmailAndPassword(auth, input.email.trim(), input.password);
    await updateProfile(cred.user, { displayName: input.displayName.trim() });
    await sendEmailVerification(cred.user);
    return cred.user;
  } catch (error) {
    clearPendingRegistration();
    throw error;
  }
}

export async function resendVerificationEmail(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function sendAccountPasswordReset(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '').toLowerCase()
        : '';
    // Prevent account enumeration via password reset responses
    if (code === 'auth/user-not-found') {
      return;
    }
    throw error;
  }
}

export async function logoutCurrentUser(): Promise<void> {
  await clearLocalUserCaches({ purgeIndexedDb: true });
  await signOut(auth);
}

async function ensureFreshVerifiedToken(user: User): Promise<void> {
  if (!user.emailVerified) return;
  if (typeof user.getIdTokenResult === 'function' && typeof user.getIdToken === 'function') {
    const tokenResult = await user.getIdTokenResult();
    if (tokenResult?.claims?.email_verified !== true) {
      await user.getIdToken(true);
    }
  } else if (typeof user.getIdToken === 'function') {
    await user.getIdToken(true);
  }
}

/**
 * Ensures the verified Firebase user has a valid `users/{uid}` document
 * and finishes any pending invite redemption after email verification.
 */
export async function ensureVerifiedUserProfile(
  user: User,
  fallbackRole: 'shopkeeper' | 'customer' = 'shopkeeper',
): Promise<UserProfile> {
  if (!user.emailVerified) {
    throw new Error('Email verification required before accessing Firestore.');
  }

  await ensureFreshVerifiedToken(user);

  const userRef = doc(db, 'users', user.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '').toLowerCase()
        : '';
    if (
      (code.includes('permission-denied') || msg.includes('missing or insufficient permissions')) &&
      typeof user.getIdToken === 'function'
    ) {
      await user.getIdToken(true);
      await new Promise((resolve) => setTimeout(resolve, 200));
      try {
        snap = await getDoc(userRef);
      } catch (retryError) {
        handleFirestoreError(retryError, OperationType.GET, `users/${user.uid}`);
      }
    } else {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
    }
  }

  const pending = getPendingRegistration();

  if (snap && snap.exists()) {
    const profile = mapUserProfile(snap.id, snap.data() as Record<string, unknown>);
    if (profile.role === 'customer' && pending?.inviteCode && pending.consentAccepted) {
      try {
        await redeemCustomerInvite(user.uid, pending.inviteCode, true);
      } finally {
        clearPendingRegistration();
      }
    } else {
      clearPendingRegistration();
    }
    return profile;
  }

  const email = (user.email ?? '').trim();
  const isBootstrappedAdmin = email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  if (pending?.role === 'admin' && !isBootstrappedAdmin) {
    clearPendingRegistration();
    await signOut(auth);
    throw new Error(
      'This Google/email account is not authorized for Admin access. Please sign in under the Shopkeeper or Customer tab.',
    );
  }
  const role: UserProfile['role'] = isBootstrappedAdmin
    ? 'admin'
    : pending?.role === 'customer'
      ? 'customer'
      : fallbackRole;
  const status: UserProfile['status'] =
    role === 'admin' || role === 'customer' ? 'active' : 'pending';

  const payload = {
    uid: user.uid,
    email,
    displayName: (pending?.displayName || user.displayName || email.split('@')[0] || 'User').slice(0, 120),
    role,
    status,
    phone: (pending?.phone || '').slice(0, 20),
    approvedBy: isBootstrappedAdmin ? user.uid : null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(userRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${user.uid}`);
  }

  if (role === 'customer' && pending?.inviteCode && pending.consentAccepted) {
    try {
      await redeemCustomerInvite(user.uid, pending.inviteCode, true);
    } finally {
      clearPendingRegistration();
    }
  } else {
    clearPendingRegistration();
  }

  try {
    const created = await getDoc(userRef);
    return mapUserProfile(created.id, (created.data() ?? payload) as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const userRef = doc(db, 'users', uid);
  return onSnapshot(
    userRef,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapUserProfile(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, `users/${uid}`);
    },
  );
}

// ---------------------------------------------------------------------------
// Admin Account Management (Metadata Only — Ledger Strictly Inaccessible)
// ---------------------------------------------------------------------------

export function subscribeAllUsers(
  onData: (users: UserProfile[]) => void,
  onError?: (err: Error) => void,
  maxUsers = 200,
): Unsubscribe {
  const q = query(collection(db, 'users'), limit(maxUsers));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapUserProfile(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'users');
    },
  );
}

export function subscribeAuditLogs(
  onData: (logs: AdminAuditLog[]) => void,
  onError?: (err: Error) => void,
  maxLogs = 100,
): Unsubscribe {
  const q = query(collection(db, 'admin_audit_logs'), limit(maxLogs));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapAuditLog(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'admin_audit_logs');
    },
  );
}

async function writeAdminAuditLog(entry: {
  action: AdminAuditLog['action'];
  targetUid: string;
  targetEmail: string;
  actorUid: string;
  actorEmail: string;
  details: string;
}): Promise<void> {
  const id = createFirestoreId('audit');
  const logRef = doc(db, 'admin_audit_logs', id);
  try {
    await setDoc(logRef, {
      id,
      action: entry.action,
      targetUid: entry.targetUid,
      targetEmail: entry.targetEmail.slice(0, 200),
      actorUid: entry.actorUid,
      actorEmail: entry.actorEmail.slice(0, 200),
      details: entry.details.slice(0, 240),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `admin_audit_logs/${id}`);
  }
}

/**
 * Registers a new Shopkeeper account using a secondary Firebase Auth instance
 * so the Admin stays signed in on the primary session.
 */
export async function adminRegisterShopkeeper(input: {
  email: string;
  tempPassword: string;
  displayName: string;
  phone?: string;
  actorProfile: UserProfile;
}): Promise<UserProfile> {
  validatePasswordStrength(input.tempPassword);
  const secAuth = getSecondaryAuth();
  const cleanEmail = input.email.trim();
  const cleanName = input.displayName.trim().slice(0, 120);
  const cleanPhone = (input.phone ?? '').trim().slice(0, 20);

  const cred = await createUserWithEmailAndPassword(secAuth, cleanEmail, input.tempPassword);
  const newUid = cred.user.uid;
  try {
    await updateProfile(cred.user, { displayName: cleanName });
    await sendEmailVerification(cred.user);
  } finally {
    await signOut(secAuth);
  }

  const userRef = doc(db, 'users', newUid);
  try {
    await setDoc(userRef, {
      uid: newUid,
      email: cleanEmail,
      displayName: cleanName,
      role: 'shopkeeper',
      status: 'active',
      phone: cleanPhone,
      approvedBy: input.actorProfile.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${newUid}`);
  }

  await writeAdminAuditLog({
    action: 'register_shopkeeper',
    targetUid: newUid,
    targetEmail: cleanEmail,
    actorUid: input.actorProfile.uid,
    actorEmail: input.actorProfile.email,
    details: `Registered active shopkeeper ${cleanName}`,
  });

  return {
    uid: newUid,
    email: cleanEmail,
    displayName: cleanName,
    role: 'shopkeeper',
    status: 'active',
    phone: cleanPhone,
    approvedBy: input.actorProfile.uid,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export async function adminUpdateShopkeeperStatus(
  target: UserProfile,
  nextStatus: 'active' | 'suspended',
  actor: UserProfile,
): Promise<void> {
  const userRef = doc(db, 'users', target.uid);
  try {
    await updateDoc(userRef, {
      status: nextStatus,
      approvedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${target.uid}`);
  }

  const action: AdminAuditLog['action'] =
    nextStatus === 'active'
      ? target.status === 'pending'
        ? 'approve_shopkeeper'
        : 'reactivate_shopkeeper'
      : 'suspend_shopkeeper';

  await writeAdminAuditLog({
    action,
    targetUid: target.uid,
    targetEmail: target.email,
    actorUid: actor.uid,
    actorEmail: actor.email,
    details: `Changed ${target.displayName} status from ${target.status} to ${nextStatus}`,
  });
}

export async function adminSendShopkeeperPasswordReset(
  target: UserProfile,
  actor: UserProfile,
): Promise<void> {
  await sendPasswordResetEmail(auth, target.email);
  await writeAdminAuditLog({
    action: 'password_reset_sent',
    targetUid: target.uid,
    targetEmail: target.email,
    actorUid: actor.uid,
    actorEmail: actor.email,
    details: `Sent password reset email to ${target.email}`,
  });
}

// ---------------------------------------------------------------------------
// Shopkeeper Multi-Store Management
// ---------------------------------------------------------------------------

export function subscribeOwnedStores(
  ownerId: string,
  onData: (stores: Store[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'stores'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapStore(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, 'stores');
    },
  );
}

export async function createStore(input: {
  ownerId: string;
  name: string;
  address?: string;
  phone?: string;
  defaultLanguage?: LanguageCode;
}): Promise<Store> {
  const storeId = createFirestoreId('store');
  const storeRef = doc(db, 'stores', storeId);
  const payload = {
    id: storeId,
    storeId,
    ownerId: input.ownerId,
    name: input.name.trim().slice(0, 100),
    address: (input.address ?? '').trim().slice(0, 240),
    phone: (input.phone ?? '').trim().slice(0, 20),
    defaultLanguage: input.defaultLanguage ?? 'hi',
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(storeRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `stores/${storeId}`);
  }

  const nowIso = new Date().toISOString();
  return {
    id: storeId,
    storeId,
    ownerId: input.ownerId,
    name: payload.name,
    address: payload.address,
    phone: payload.phone,
    defaultLanguage: payload.defaultLanguage,
    archived: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export async function updateStore(
  storeId: string,
  patch: {
    name?: string;
    address?: string;
    phone?: string;
    defaultLanguage?: LanguageCode;
    archived?: boolean;
  },
): Promise<void> {
  const storeRef = doc(db, 'stores', storeId);
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.name !== undefined) cleanPatch.name = patch.name.trim().slice(0, 100);
  if (patch.address !== undefined) cleanPatch.address = patch.address.trim().slice(0, 240);
  if (patch.phone !== undefined) cleanPatch.phone = patch.phone.trim().slice(0, 20);
  if (patch.defaultLanguage !== undefined) cleanPatch.defaultLanguage = patch.defaultLanguage;
  if (patch.archived !== undefined) cleanPatch.archived = patch.archived;

  try {
    await updateDoc(storeRef, cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${storeId}`);
  }
}

export async function archiveOrDeleteStore(
  store: Store,
): Promise<{ action: 'archived' | 'unarchived' | 'deleted'; message: string }> {
  const storeRef = doc(db, 'stores', store.id);
  const custSnap = await getDocs(query(collection(db, 'stores', store.id, 'customers'), limit(1)));
  const txSnap = await getDocs(query(collection(db, 'stores', store.id, 'transactions'), limit(1)));
  const isEmpty = custSnap.empty && txSnap.empty;

  if (store.archived && isEmpty) {
    try {
      await deleteDoc(storeRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `stores/${store.id}`);
    }
    return {
      action: 'deleted',
      message: 'Empty archived store permanently deleted.',
    };
  }

  const nextArchived = !store.archived;
  try {
    await updateDoc(storeRef, {
      archived: nextArchived,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `stores/${store.id}`);
  }

  return {
    action: nextArchived ? 'archived' : 'unarchived',
    message: nextArchived
      ? isEmpty
        ? 'Store archived. You can permanently delete it while archived.'
        : 'Store archived to safely preserve customers and ledger history.'
      : 'Store restored from archive.',
  };
}

// ---------------------------------------------------------------------------
// Store-Scoped Customers & Immutable Transactions
// ---------------------------------------------------------------------------

export function subscribeStoreCustomers(
  storeId: string,
  ownerId: string,
  onData: (customers: Customer[]) => void,
  onError?: (err: Error) => void,
  maxCustomers = 500,
): Unsubscribe {
  const q = query(
    collection(db, 'stores', storeId, 'customers'),
    where('ownerId', '==', ownerId),
    limit(maxCustomers),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => mapCustomer(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, `stores/${storeId}/customers`);
    },
  );
}

export function subscribeStoreTransactions(
  storeId: string,
  ownerId: string,
  onData: (transactions: Transaction[], hasMore?: boolean) => void,
  onError?: (err: Error) => void,
  maxTransactions = 300,
): Unsubscribe {
  const q = query(
    collection(db, 'stores', storeId, 'transactions'),
    where('ownerId', '==', ownerId),
    orderBy('timestamp', 'desc'),
    limit(maxTransactions),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) =>
        mapTransaction(d.id, d.data() as Record<string, unknown>),
      );
      onData(list, snap.docs.length >= maxTransactions);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, `stores/${storeId}/transactions`);
    },
  );
}

export async function fetchOlderStoreTransactions(input: {
  storeId: string;
  ownerId: string;
  beforeTimestamp: string;
  pageSize?: number;
}): Promise<{ transactions: Transaction[]; hasMore: boolean }> {
  const pageSize = input.pageSize ?? 300;
  const q = query(
    collection(db, 'stores', input.storeId, 'transactions'),
    where('ownerId', '==', input.ownerId),
    orderBy('timestamp', 'desc'),
    startAfter(input.beforeTimestamp),
    limit(pageSize),
  );
  try {
    const snap = await getDocs(q);
    const transactions = snap.docs.map((d) =>
      mapTransaction(d.id, d.data() as Record<string, unknown>),
    );
    return {
      transactions,
      hasMore: snap.docs.length >= pageSize,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `stores/${input.storeId}/transactions`);
  }
}

function sanitizeAliases(aliases: string[]): string[] {
  return aliases
    .map((a) => a.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 10);
}

export async function createStoreCustomer(input: {
  id?: string;
  storeId: string;
  storeName: string;
  ownerId: string;
  name: string;
  phone: string;
  aliases: string[];
  creditLimit: number;
  preferredLanguage: LanguageCode;
}): Promise<Customer> {
  const customerId = input.id ?? createFirestoreId('cust');
  const custRef = doc(db, 'stores', input.storeId, 'customers', customerId);
  const cleanAliases = sanitizeAliases(input.aliases);
  const cleanName = input.name.trim().slice(0, 120);
  const cleanPhone = input.phone.trim().slice(0, 20);
  const cleanStoreName = input.storeName.trim().slice(0, 100) || 'Kirana Store';
  const cleanLimit = clampMoney(Number(input.creditLimit) || 0, 0, MAX_MONEY_AMOUNT);

  const payload = {
    id: customerId,
    storeId: input.storeId,
    ownerId: input.ownerId,
    storeName: cleanStoreName,
    name: cleanName,
    phone: cleanPhone,
    aliases: cleanAliases,
    creditLimit: cleanLimit,
    preferredLanguage: input.preferredLanguage,
    archived: false,
    lastReminderAt: null,
    linkedUserId: null,
    inviteCode: null,
    consentAccepted: false,
    consentAt: null,
    cachedBalance: 0,
    cachedTotalCredit: 0,
    cachedTotalPayment: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(custRef, payload);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.CREATE,
      `stores/${input.storeId}/customers/${customerId}`,
    );
  }

  return {
    id: customerId,
    storeId: input.storeId,
    ownerId: input.ownerId,
    storeName: cleanStoreName,
    name: cleanName,
    phone: cleanPhone,
    aliases: cleanAliases,
    creditLimit: cleanLimit,
    preferredLanguage: input.preferredLanguage,
    archived: false,
    lastReminderAt: null,
    linkedUserId: null,
    inviteCode: null,
    consentAccepted: false,
    consentAt: null,
    cachedBalance: 0,
    cachedTotalCredit: 0,
    cachedTotalPayment: 0,
    createdAt: new Date().toISOString(),
  };
}

export async function updateStoreCustomer(
  storeId: string,
  customerId: string,
  patch: {
    name?: string;
    phone?: string;
    aliases?: string[];
    creditLimit?: number;
    preferredLanguage?: LanguageCode;
    archived?: boolean;
    lastReminderAt?: string | null;
    storeName?: string;
  },
): Promise<void> {
  const custRef = doc(db, 'stores', storeId, 'customers', customerId);
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.name !== undefined) cleanPatch.name = patch.name.trim().slice(0, 120);
  if (patch.phone !== undefined) cleanPatch.phone = patch.phone.trim().slice(0, 20);
  if (patch.aliases !== undefined) cleanPatch.aliases = sanitizeAliases(patch.aliases);
  if (patch.creditLimit !== undefined) {
    cleanPatch.creditLimit = clampMoney(Number(patch.creditLimit) || 0, 0, MAX_MONEY_AMOUNT);
  }
  if (patch.preferredLanguage !== undefined) cleanPatch.preferredLanguage = patch.preferredLanguage;
  if (patch.archived !== undefined) cleanPatch.archived = patch.archived;
  if (patch.lastReminderAt !== undefined) cleanPatch.lastReminderAt = patch.lastReminderAt;
  if (patch.storeName !== undefined) cleanPatch.storeName = patch.storeName.trim().slice(0, 100);

  try {
    await updateDoc(custRef, cleanPatch);
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `stores/${storeId}/customers/${customerId}`,
    );
  }
}

export async function deleteOrArchiveStoreCustomer(
  storeId: string,
  customer: Customer,
  balance: number,
  txCount: number,
): Promise<{ action: 'deleted' | 'archived'; message: string }> {
  const custRef = doc(db, 'stores', storeId, 'customers', customer.id);
  if (Math.abs(balance) < 0.01 && txCount === 0) {
    try {
      await deleteDoc(custRef);
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.DELETE,
        `stores/${storeId}/customers/${customer.id}`,
      );
    }
    return {
      action: 'deleted',
      message: 'Customer permanently deleted (zero balance & no history).',
    };
  }

  try {
    await updateDoc(custRef, {
      archived: !customer.archived,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.UPDATE,
      `stores/${storeId}/customers/${customer.id}`,
    );
  }

  return {
    action: 'archived',
    message: 'Customer archived to preserve immutable ledger history.',
  };
}

function computeTotalsFromTxs(customerId: string, txs: Transaction[]): {
  cachedBalance: number;
  cachedTotalCredit: number;
  cachedTotalPayment: number;
} {
  let credits = 0;
  let payments = 0;
  for (const tx of txs) {
    if (tx.customerId !== customerId) continue;
    if (tx.status !== 'active' || tx.isReversal) continue;
    if (tx.type === 'credit') credits += tx.amount;
    else payments += tx.amount;
  }
  const cachedTotalCredit = Math.round(credits * 100) / 100;
  const cachedTotalPayment = Math.round(payments * 100) / 100;
  const cachedBalance = Math.round((cachedTotalCredit - cachedTotalPayment) * 100) / 100;
  return { cachedBalance, cachedTotalCredit, cachedTotalPayment };
}

export async function addStoreTransaction(input: {
  storeId: string;
  ownerId: string;
  customer: Customer;
  allStoreTransactions: Transaction[];
  type: TransactionType;
  amount: number;
  timestamp?: string;
  mode: PaymentMode;
  description: string;
  promiseDate?: string | null;
}): Promise<Transaction> {
  const txnId = createFirestoreId('tx');
  const nowIso = new Date().toISOString();
  const cleanAmount = clampMoney(Number(input.amount), 0, MAX_MONEY_AMOUNT);
  if (cleanAmount <= 0 || !Number.isFinite(input.amount) || input.amount > MAX_MONEY_AMOUNT) {
    throw new Error('Transaction amount must be between ₹0.01 and ₹1,00,00,000.');
  }
  const cleanTimestamp = input.timestamp ?? nowIso;

  const newTx: Transaction = {
    id: txnId,
    storeId: input.storeId,
    ownerId: input.ownerId,
    customerId: input.customer.id,
    linkedCustomerUid: input.customer.linkedUserId ?? null,
    type: input.type,
    amount: cleanAmount,
    timestamp: cleanTimestamp,
    createdAt: nowIso,
    mode: input.mode,
    description: input.description.trim().slice(0, 240),
    promiseDate: input.promiseDate ?? null,
    status: 'active',
    isReversal: false,
    reversalOf: null,
    reversalReason: null,
  };

  const txRef = doc(db, 'stores', input.storeId, 'transactions', txnId);
  const custRef = doc(db, 'stores', input.storeId, 'customers', input.customer.id);

  try {
    await runTransaction(db, async (txn) => {
      const custSnap = await txn.get(custRef);
      const currentCust = custSnap.exists()
        ? (custSnap.data() as Customer)
        : input.customer;

      const currentCredit = typeof currentCust.cachedTotalCredit === 'number' ? currentCust.cachedTotalCredit : 0;
      const currentPayment = typeof currentCust.cachedTotalPayment === 'number' ? currentCust.cachedTotalPayment : 0;

      const newCredit = Math.round((currentCredit + (input.type === 'credit' ? cleanAmount : 0)) * 100) / 100;
      const newPayment = Math.round((currentPayment + (input.type === 'payment' ? cleanAmount : 0)) * 100) / 100;
      const newBalance = Math.round((newCredit - newPayment) * 100) / 100;

      txn.set(txRef, {
        id: txnId,
        storeId: input.storeId,
        ownerId: input.ownerId,
        customerId: input.customer.id,
        linkedCustomerUid: currentCust.linkedUserId ?? input.customer.linkedUserId ?? null,
        type: input.type,
        amount: cleanAmount,
        timestamp: cleanTimestamp,
        mode: input.mode,
        description: newTx.description,
        promiseDate: newTx.promiseDate,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      txn.update(custRef, {
        cachedBalance: newBalance,
        cachedTotalCredit: newCredit,
        cachedTotalPayment: newPayment,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `stores/${input.storeId}/transactions/${txnId}`,
    );
  }

  return newTx;
}

export async function reverseStoreTransaction(input: {
  storeId: string;
  ownerId: string;
  targetTx: Transaction;
  customer: Customer | undefined;
  allStoreTransactions: Transaction[];
  reason: string;
}): Promise<Transaction> {
  const { targetTx } = input;
  if (targetTx.isReversal) {
    throw new Error('Cannot reverse a reversal record.');
  }
  if (targetTx.status === 'reversed') {
    throw new Error('Transaction is already reversed.');
  }

  const revId = createFirestoreId('rev');
  const nowIso = new Date().toISOString();
  const cleanReason = (input.reason || 'Correction').trim().slice(0, 240);
  const revDescription = `Reversal of ${targetTx.type} (${targetTx.description || 'entry'}): ${cleanReason}`.slice(
    0,
    240,
  );

  const reversalTx: Transaction = {
    id: revId,
    storeId: input.storeId,
    ownerId: input.ownerId,
    customerId: targetTx.customerId,
    linkedCustomerUid: input.customer?.linkedUserId ?? targetTx.linkedCustomerUid ?? null,
    type: targetTx.type === 'credit' ? 'payment' : 'credit',
    amount: targetTx.amount,
    timestamp: nowIso,
    createdAt: nowIso,
    mode: targetTx.mode,
    description: revDescription,
    promiseDate: null,
    status: 'active',
    isReversal: true,
    reversalOf: targetTx.id,
    reversalReason: cleanReason,
  };

  const targetRef = doc(db, 'stores', input.storeId, 'transactions', targetTx.id);
  const revRef = doc(db, 'stores', input.storeId, 'transactions', revId);
  const custRef = doc(db, 'stores', input.storeId, 'customers', targetTx.customerId);

  try {
    await runTransaction(db, async (txn) => {
      const targetSnap = await txn.get(targetRef);
      if (!targetSnap.exists()) {
        throw new Error('Target transaction not found.');
      }
      const liveTarget = targetSnap.data() as Transaction;
      if (liveTarget.status === 'reversed') {
        throw new Error('Transaction is already reversed.');
      }

      const custSnap = await txn.get(custRef);
      const currentCust = custSnap.exists() ? (custSnap.data() as Customer) : input.customer;

      const currentCredit = typeof currentCust?.cachedTotalCredit === 'number' ? currentCust.cachedTotalCredit : 0;
      const currentPayment = typeof currentCust?.cachedTotalPayment === 'number' ? currentCust.cachedTotalPayment : 0;

      const newCredit = Math.round(
        Math.max(0, currentCredit - (liveTarget.type === 'credit' ? liveTarget.amount : 0)) * 100,
      ) / 100;
      const newPayment = Math.round(
        Math.max(0, currentPayment - (liveTarget.type === 'payment' ? liveTarget.amount : 0)) * 100,
      ) / 100;
      const newBalance = Math.round((newCredit - newPayment) * 100) / 100;

      txn.update(targetRef, {
        status: 'reversed',
        updatedAt: serverTimestamp(),
      });

      txn.set(revRef, {
        id: revId,
        storeId: input.storeId,
        ownerId: input.ownerId,
        customerId: targetTx.customerId,
        linkedCustomerUid: reversalTx.linkedCustomerUid,
        type: reversalTx.type,
        amount: reversalTx.amount,
        timestamp: reversalTx.timestamp,
        mode: reversalTx.mode,
        description: reversalTx.description,
        promiseDate: null,
        status: 'active',
        isReversal: true,
        reversalOf: targetTx.id,
        reversalReason: cleanReason,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (custSnap.exists()) {
        txn.update(custRef, {
          cachedBalance: newBalance,
          cachedTotalCredit: newCredit,
          cachedTotalPayment: newPayment,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `stores/${input.storeId}/transactions/${revId}`,
    );
  }

  return reversalTx;
}

// ---------------------------------------------------------------------------
// Customer Invite Codes & Account Linking
// ---------------------------------------------------------------------------

export async function generateCustomerInvite(input: {
  store: Store;
  customer: Customer;
  ownerId: string;
}): Promise<CustomerInvite> {
  const code = generateInviteCode(input.store.name);
  const inviteRef = doc(db, 'customer_invites', code);
  const custRef = doc(db, 'stores', input.store.id, 'customers', input.customer.id);

  const expiresDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const expiresAtIso = expiresDate.toISOString();
  const maskedPhone = maskPhoneForInvite(input.customer.phone);

  const batch = writeBatch(db);
  batch.set(inviteRef, {
    code,
    storeId: input.store.id,
    storeName: input.store.name.slice(0, 100),
    customerId: input.customer.id,
    customerName: input.customer.name.slice(0, 120),
    ownerId: input.ownerId,
    phone: maskedPhone,
    status: 'open',
    redeemedBy: null,
    expiresAt: Timestamp.fromDate(expiresDate),
    consentAccepted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(custRef, {
    inviteCode: code,
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `customer_invites/${code}`);
  }

  const nowIso = new Date().toISOString();
  return {
    code,
    storeId: input.store.id,
    storeName: input.store.name,
    customerId: input.customer.id,
    customerName: input.customer.name,
    ownerId: input.ownerId,
    phone: maskedPhone,
    status: 'open',
    redeemedBy: null,
    expiresAt: expiresAtIso,
    consentAccepted: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Redeems an open shopkeeper invite code atomically across:
 * 1. `customer_invites/{code}`
 * 2. `stores/{storeId}/customers/{customerId}`
 * 3. `users/{uid}/linked_stores/{linkId}`
 */
export async function redeemCustomerInvite(
  userId: string,
  rawCode: string,
  consentAccepted: boolean,
): Promise<CustomerStoreLink> {
  if (!consentAccepted) {
    throw new Error('Please accept the DPDP Act 2023 consent notice to link your account.');
  }
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (code.length < 6) {
    throw new Error('Invalid invite code format.');
  }

  const inviteRef = doc(db, 'customer_invites', code);
  let inviteSnap;
  try {
    inviteSnap = await getDoc(inviteRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `customer_invites/${code}`);
  }

  if (!inviteSnap || !inviteSnap.exists()) {
    throw new Error('Invite code not found. Please check with your kirana shopkeeper.');
  }

  const invite = mapInvite(inviteSnap.id, inviteSnap.data() as Record<string, unknown>);
  if (invite.status === 'redeemed' && invite.redeemedBy === userId) {
    const linkId = `${invite.storeId}_${invite.customerId}`;
    return {
      id: linkId,
      userId,
      storeId: invite.storeId,
      storeName: invite.storeName,
      customerId: invite.customerId,
      inviteCode: code,
      createdAt: invite.updatedAt,
    };
  }
  if (invite.status !== 'open') {
    throw new Error('This invite code has already been used or revoked.');
  }
  if (invite.expiresAt && new Date(invite.expiresAt).getTime() < Date.now()) {
    throw new Error('This invite code has expired. Please ask your shopkeeper for a new code.');
  }

  const linkId = `${invite.storeId}_${invite.customerId}`.replace(/[^a-zA-Z0-9_-]/g, '');
  const custRef = doc(db, 'stores', invite.storeId, 'customers', invite.customerId);
  const linkRef = doc(db, 'users', userId, 'linked_stores', linkId);
  const consentAtIso = new Date().toISOString();

  const batch = writeBatch(db);
  batch.update(inviteRef, {
    status: 'redeemed',
    redeemedBy: userId,
    consentAccepted: true,
    updatedAt: serverTimestamp(),
  });
  batch.update(custRef, {
    linkedUserId: userId,
    consentAccepted: true,
    consentAt: consentAtIso,
    updatedAt: serverTimestamp(),
  });
  batch.set(linkRef, {
    id: linkId,
    userId,
    storeId: invite.storeId,
    storeName: invite.storeName.slice(0, 100),
    customerId: invite.customerId,
    inviteCode: code,
    createdAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `customer_invites/${code}`);
  }

  return {
    id: linkId,
    userId,
    storeId: invite.storeId,
    storeName: invite.storeName,
    customerId: invite.customerId,
    inviteCode: code,
    createdAt: consentAtIso,
  };
}

/**
 * Backfills `linkedCustomerUid` on historical transactions once a customer redeems their invite,
 * so the customer immediately sees their full historical ledger read-only.
 */
export async function syncLinkedCustomerUidOnTransactions(
  storeId: string,
  customers: Customer[],
  transactions: Transaction[],
): Promise<number> {
  const custMap = new Map(customers.map((c) => [c.id, c]));
  const toUpdate = transactions.filter((tx) => {
    const cust = custMap.get(tx.customerId);
    return cust?.linkedUserId && tx.linkedCustomerUid !== cust.linkedUserId;
  });
  if (toUpdate.length === 0) return 0;

  let count = 0;
  for (let i = 0; i < toUpdate.length; i += 400) {
    const slice = toUpdate.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const tx of slice) {
      const cust = custMap.get(tx.customerId);
      if (!cust?.linkedUserId) continue;
      batch.update(doc(db, 'stores', storeId, 'transactions', tx.id), {
        linkedCustomerUid: cust.linkedUserId,
        updatedAt: serverTimestamp(),
      });
      count++;
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `stores/${storeId}/transactions`);
    }
  }
  return count;
}

// ---------------------------------------------------------------------------
// Customer Read-Only Subscriptions
// ---------------------------------------------------------------------------

export function subscribeCustomerLinkedStores(
  userId: string,
  onData: (links: CustomerStoreLink[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'users', userId, 'linked_stores'),
    where('userId', '==', userId),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => mapStoreLink(d.id, d.data() as Record<string, unknown>));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, `users/${userId}/linked_stores`);
    },
  );
}

export function subscribeLinkedCustomerRecordAndTxs(
  link: CustomerStoreLink,
  customerUid: string,
  onCustomer: (customer: Customer | null) => void,
  onTransactions: (transactions: Transaction[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const custRef = doc(db, 'stores', link.storeId, 'customers', link.customerId);
  const unsubCust = onSnapshot(
    custRef,
    (snap) => {
      if (!snap.exists()) {
        onCustomer(null);
        return;
      }
      onCustomer(mapCustomer(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      if (onError) onError(error);
      else {
        handleFirestoreError(
          error,
          OperationType.GET,
          `stores/${link.storeId}/customers/${link.customerId}`,
        );
      }
    },
  );

  const txQuery = query(
    collection(db, 'stores', link.storeId, 'transactions'),
    where('linkedCustomerUid', '==', customerUid),
    orderBy('timestamp', 'desc'),
    limit(300),
  );
  const unsubTx = onSnapshot(
    txQuery,
    (snap) => {
      const list = snap.docs
        .map((d) => mapTransaction(d.id, d.data() as Record<string, unknown>))
        .filter((tx) => tx.customerId === link.customerId);
      onTransactions(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, `stores/${link.storeId}/transactions`);
    },
  );

  return () => {
    unsubCust();
    unsubTx();
  };
}

// ---------------------------------------------------------------------------
// Backup Restore & Multi-Store Combined Summary Helpers
// ---------------------------------------------------------------------------

export async function restoreBackupToStore(input: {
  store: Store;
  ownerId: string;
  customers: Customer[];
  transactions: Transaction[];
}): Promise<{ customersRestored: number; transactionsRestored: number }> {
  const idMap = new Map<string, string>();

  // Step 1: Create customers with zero cached balances first (matching firestore.rules create invariant)
  const createdCustomers: Customer[] = [];
  for (let i = 0; i < input.customers.length; i += 400) {
    const slice = input.customers.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const c of slice) {
      const newCustId = createFirestoreId('cust');
      idMap.set(c.id, newCustId);
      const custRef = doc(db, 'stores', input.store.id, 'customers', newCustId);
      const cleanAliases = sanitizeAliases(c.aliases);
      batch.set(custRef, {
        id: newCustId,
        storeId: input.store.id,
        ownerId: input.ownerId,
        storeName: input.store.name.slice(0, 100),
        name: c.name.trim().slice(0, 120),
        phone: (c.phone ?? '').trim().slice(0, 20),
        aliases: cleanAliases,
        creditLimit: clampMoney(Number(c.creditLimit) || 0, 0, MAX_MONEY_AMOUNT),
        preferredLanguage: c.preferredLanguage ?? 'hi',
        archived: Boolean(c.archived),
        lastReminderAt: c.lastReminderAt ?? null,
        linkedUserId: null,
        inviteCode: null,
        consentAccepted: false,
        consentAt: null,
        cachedBalance: 0,
        cachedTotalCredit: 0,
        cachedTotalPayment: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdCustomers.push({
        ...c,
        id: newCustId,
        storeId: input.store.id,
        ownerId: input.ownerId,
        storeName: input.store.name,
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `stores/${input.store.id}/customers`);
    }
  }

  // Step 2: Create active transactions (skip reversal markers on legacy imports by recreating active entries cleanly)
  const importedTxs: Transaction[] = [];
  const validTxs = input.transactions.filter(
    (t) =>
      !t.isReversal &&
      t.status === 'active' &&
      idMap.has(t.customerId) &&
      Number.isFinite(t.amount) &&
      t.amount > 0 &&
      t.amount <= MAX_MONEY_AMOUNT,
  );
  for (let i = 0; i < validTxs.length; i += 400) {
    const slice = validTxs.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const tx of slice) {
      const newTxId = createFirestoreId('tx');
      const mappedCustId = idMap.get(tx.customerId)!;
      const txRef = doc(db, 'stores', input.store.id, 'transactions', newTxId);
      const cleanAmt = clampMoney(tx.amount, 0.01, MAX_MONEY_AMOUNT);
      batch.set(txRef, {
        id: newTxId,
        storeId: input.store.id,
        ownerId: input.ownerId,
        customerId: mappedCustId,
        linkedCustomerUid: null,
        type: tx.type,
        amount: cleanAmt,
        timestamp: tx.timestamp,
        mode: tx.mode,
        description: (tx.description ?? '').slice(0, 240),
        promiseDate: tx.promiseDate ?? null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      importedTxs.push({
        ...tx,
        id: newTxId,
        amount: cleanAmt,
        storeId: input.store.id,
        ownerId: input.ownerId,
        customerId: mappedCustId,
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `stores/${input.store.id}/transactions`);
    }
  }

  // Step 3: Update customer cached totals
  for (let i = 0; i < createdCustomers.length; i += 400) {
    const slice = createdCustomers.slice(i, i + 400);
    const batch = writeBatch(db);
    for (const c of slice) {
      const totals = computeTotalsFromTxs(c.id, importedTxs);
      batch.update(doc(db, 'stores', input.store.id, 'customers', c.id), {
        ...totals,
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `stores/${input.store.id}/customers`);
    }
  }

  return {
    customersRestored: createdCustomers.length,
    transactionsRestored: importedTxs.length,
  };
}

export interface StoreAggregateSummary {
  store: Store;
  customers: Customer[];
  transactions: Transaction[];
  totalOutstanding: number;
}

/**
 * Computes multi-store combined outstanding totals using each customer's atomically
 * maintained `cachedBalance` field, avoiding scanning hundreds of transactions per store.
 */
export async function fetchAllOwnedStoresSummary(
  ownerId: string,
  stores: Store[],
): Promise<StoreAggregateSummary[]> {
  const results: StoreAggregateSummary[] = [];
  for (const store of stores.filter((s) => !s.archived)) {
    try {
      const custSnap = await getDocs(
        query(
          collection(db, 'stores', store.id, 'customers'),
          where('ownerId', '==', ownerId),
          limit(500),
        ),
      );
      const customers = custSnap.docs.map((d) =>
        mapCustomer(d.id, d.data() as Record<string, unknown>),
      );
      let totalOutstanding = 0;
      for (const c of customers) {
        if (c.archived) continue;
        const bal = typeof c.cachedBalance === 'number' ? c.cachedBalance : 0;
        if (bal > 0) totalOutstanding += bal;
      }
      results.push({
        store,
        customers,
        transactions: [],
        totalOutstanding: Math.round(totalOutstanding * 100) / 100,
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, `stores/${store.id}`);
    }
  }
  return results;
}

// ---------------------------------------------------------------------------
// DPDP Act 2023 Customer Self-Unlink & Account Erasure
// ---------------------------------------------------------------------------

export async function unlinkCustomerStore(
  userId: string,
  link: CustomerStoreLink,
): Promise<void> {
  const custRef = doc(db, 'stores', link.storeId, 'customers', link.customerId);
  const linkRef = doc(db, 'users', userId, 'linked_stores', link.id);
  const batch = writeBatch(db);
  batch.update(custRef, {
    linkedUserId: null,
    consentAccepted: false,
    consentAt: null,
    updatedAt: serverTimestamp(),
  });
  batch.delete(linkRef);

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${userId}/linked_stores/${link.id}`);
  }
}

export async function deleteCustomerAccountData(
  userId: string,
  links: CustomerStoreLink[],
): Promise<{ authDeleted: boolean }> {
  for (const link of links) {
    await unlinkCustomerStore(userId, link);
  }

  try {
    await deleteDoc(doc(db, 'users', userId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${userId}`);
  }

  await clearLocalUserCaches({ purgeIndexedDb: true });

  const currentUser = auth.currentUser;
  if (currentUser && currentUser.uid === userId) {
    try {
      await deleteUser(currentUser);
      return { authDeleted: true };
    } catch {
      await signOut(auth);
      return { authDeleted: false };
    }
  }
  return { authDeleted: true };
}
