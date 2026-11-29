import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const RULES_SOURCE = fs.readFileSync(RULES_PATH, 'utf8');
const HAS_EMULATOR = Boolean(process.env.FIRESTORE_EMULATOR_HOST);

describe('Firestore Security Rules — Static Contract Verification', () => {
  it('enforces default deny, verified email, role immutability, store isolation, admin ledger isolation, and immutable transactions', () => {
    expect(RULES_SOURCE).toContain('allow read, write: if false;');
    expect(RULES_SOURCE).toContain('request.auth.token.email_verified == true');
    expect(RULES_SOURCE).toContain("incoming().role == existing().role");
    expect(RULES_SOURCE).toContain("incoming().status == existing().status");
    expect(RULES_SOURCE).toContain("get(/databases/$(database)/documents/stores/$(storeId)).data.ownerId == request.auth.uid");
    expect(RULES_SOURCE).toContain("existing().linkedUserId == request.auth.uid");
    expect(RULES_SOURCE).toContain("existing().linkedCustomerUid == request.auth.uid");
    expect(RULES_SOURCE).toContain("allow delete: if false;");
    expect(RULES_SOURCE).toContain("isActiveShopkeeper() && existing().ownerId == request.auth.uid");
  });
});

describe.skipIf(!HAS_EMULATOR)('Firestore Security Rules — Emulator Isolation Tests', () => {
  let testEnv: RulesTestEnvironment;

  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: 'linen-bazaar-ndrm3-rules-test',
      firestore: {
        rules: RULES_SOURCE,
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const adminDb = ctx.firestore();
      await setDoc(doc(adminDb, 'users', 'admin1'), {
        uid: 'admin1',
        email: 'puneetgupta11459282@gmail.com',
        displayName: 'Admin',
        role: 'admin',
        status: 'active',
        phone: '',
        approvedBy: 'admin1',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(adminDb, 'users', 'sk1'), {
        uid: 'sk1',
        email: 'sk1@kirana.in',
        displayName: 'Shopkeeper 1',
        role: 'shopkeeper',
        status: 'active',
        phone: '',
        approvedBy: 'admin1',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(adminDb, 'users', 'sk2'), {
        uid: 'sk2',
        email: 'sk2@kirana.in',
        displayName: 'Shopkeeper 2',
        role: 'shopkeeper',
        status: 'active',
        phone: '',
        approvedBy: 'admin1',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(adminDb, 'users', 'cust1'), {
        uid: 'cust1',
        email: 'cust1@example.com',
        displayName: 'Customer 1',
        role: 'customer',
        status: 'active',
        phone: '',
        approvedBy: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(adminDb, 'stores', 'store1'), {
        id: 'store1',
        storeId: 'store1',
        ownerId: 'sk1',
        name: 'Store One',
        address: 'Market',
        phone: '9876543210',
        defaultLanguage: 'hi',
        archived: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(adminDb, 'stores', 'store1', 'customers', 'c1'), {
        id: 'c1',
        storeId: 'store1',
        ownerId: 'sk1',
        storeName: 'Store One',
        name: 'Ramesh',
        phone: '9876543210',
        aliases: [],
        creditLimit: 5000,
        preferredLanguage: 'hi',
        archived: false,
        linkedUserId: 'cust1',
        inviteCode: null,
        consentAccepted: true,
        cachedBalance: 500,
        cachedTotalCredit: 500,
        cachedTotalPayment: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(adminDb, 'stores', 'store1', 'transactions', 'tx1'), {
        id: 'tx1',
        storeId: 'store1',
        ownerId: 'sk1',
        customerId: 'c1',
        linkedCustomerUid: 'cust1',
        type: 'credit',
        amount: 500,
        timestamp: '2026-06-15T10:00:00.000Z',
        mode: 'other',
        description: 'Ration',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  it('denies unauthenticated and unverified reads/writes', async () => {
    const anon = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anon, 'stores', 'store1')));

    const unverified = testEnv
      .authenticatedContext('sk1', { email: 'sk1@kirana.in', email_verified: false })
      .firestore();
    await assertFails(getDoc(doc(unverified, 'stores', 'store1')));
  });

  it('prevents cross-store and cross-shopkeeper access', async () => {
    const sk1Db = testEnv
      .authenticatedContext('sk1', { email: 'sk1@kirana.in', email_verified: true })
      .firestore();
    const sk2Db = testEnv
      .authenticatedContext('sk2', { email: 'sk2@kirana.in', email_verified: true })
      .firestore();

    await assertSucceeds(getDoc(doc(sk1Db, 'stores', 'store1')));
    await assertSucceeds(getDoc(doc(sk1Db, 'stores', 'store1', 'customers', 'c1')));

    // Shopkeeper 2 cannot read or write Shopkeeper 1's store, customers, or transactions
    await assertFails(getDoc(doc(sk2Db, 'stores', 'store1')));
    await assertFails(getDoc(doc(sk2Db, 'stores', 'store1', 'customers', 'c1')));
    await assertFails(getDoc(doc(sk2Db, 'stores', 'store1', 'transactions', 'tx1')));
    await assertFails(
      setDoc(doc(sk2Db, 'stores', 'store1', 'transactions', 'tx-hack'), {
        id: 'tx-hack',
        storeId: 'store1',
        ownerId: 'sk2',
        customerId: 'c1',
        type: 'credit',
        amount: 999,
        timestamp: '2026-06-15T10:00:00.000Z',
        mode: 'other',
        description: 'Hack',
        status: 'active',
        isReversal: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('blocks Admin from reading store ledgers, customers, or transactions', async () => {
    const adminDb = testEnv
      .authenticatedContext('admin1', {
        email: 'puneetgupta11459282@gmail.com',
        email_verified: true,
      })
      .firestore();

    await assertSucceeds(getDoc(doc(adminDb, 'users', 'sk1')));
    await assertFails(getDoc(doc(adminDb, 'stores', 'store1')));
    await assertFails(getDoc(doc(adminDb, 'stores', 'store1', 'customers', 'c1')));
    await assertFails(getDoc(doc(adminDb, 'stores', 'store1', 'transactions', 'tx1')));
  });

  it('enforces Customer read-only isolation and blocks role self-escalation', async () => {
    const custDb = testEnv
      .authenticatedContext('cust1', { email: 'cust1@example.com', email_verified: true })
      .firestore();

    // Linked customer can read their own record and transaction
    await assertSucceeds(getDoc(doc(custDb, 'stores', 'store1', 'customers', 'c1')));
    await assertSucceeds(getDoc(doc(custDb, 'stores', 'store1', 'transactions', 'tx1')));

    // Customer cannot read store metadata or write transactions
    await assertFails(getDoc(doc(custDb, 'stores', 'store1')));
    await assertFails(
      setDoc(doc(custDb, 'stores', 'store1', 'transactions', 'tx-cust-hack'), {
        id: 'tx-cust-hack',
        storeId: 'store1',
        ownerId: 'sk1',
        customerId: 'c1',
        type: 'payment',
        amount: 500,
        timestamp: '2026-06-15T10:00:00.000Z',
        mode: 'upi',
        description: 'Fake payment',
        status: 'active',
        isReversal: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Customer cannot escalate own role to admin or shopkeeper
    await assertFails(
      updateDoc(doc(custDb, 'users', 'cust1'), {
        role: 'admin',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('blocks deleting transactions or editing historical transaction amounts', async () => {
    const sk1Db = testEnv
      .authenticatedContext('sk1', { email: 'sk1@kirana.in', email_verified: true })
      .firestore();

    await assertFails(deleteDoc(doc(sk1Db, 'stores', 'store1', 'transactions', 'tx1')));
    await assertFails(
      updateDoc(doc(sk1Db, 'stores', 'store1', 'transactions', 'tx1'), {
        amount: 10,
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('allows shopkeeper to create customer invite with expiresAt and blocks forged owner invites', async () => {
    const sk1Db = testEnv
      .authenticatedContext('sk1', { email: 'sk1@kirana.in', email_verified: true })
      .firestore();
    const sk2Db = testEnv
      .authenticatedContext('sk2', { email: 'sk2@kirana.in', email_verified: true })
      .firestore();

    await assertSucceeds(
      setDoc(doc(sk1Db, 'customer_invites', 'INV12345'), {
        code: 'INV12345',
        storeId: 'store1',
        storeName: 'Store One',
        customerId: 'c1',
        customerName: 'Ramesh',
        ownerId: 'sk1',
        phone: '9876543210',
        status: 'open',
        redeemedBy: null,
        expiresAt: '2026-12-31T23:59:59.000Z',
        consentAccepted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    await assertFails(
      setDoc(doc(sk2Db, 'customer_invites', 'INV99999'), {
        code: 'INV99999',
        storeId: 'store1',
        storeName: 'Store One',
        customerId: 'c1',
        customerName: 'Ramesh',
        ownerId: 'sk2',
        phone: '9876543210',
        status: 'open',
        redeemedBy: null,
        expiresAt: '2026-12-31T23:59:59.000Z',
        consentAccepted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });
});
