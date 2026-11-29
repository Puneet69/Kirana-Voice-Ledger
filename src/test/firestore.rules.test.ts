import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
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
      await setDoc(doc(adminDb, 'users', 'skSusp'), {
        uid: 'skSusp',
        email: 'sksusp@kirana.in',
        displayName: 'Suspended Shopkeeper',
        role: 'shopkeeper',
        status: 'suspended',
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
      await setDoc(doc(adminDb, 'users', 'cust2'), {
        uid: 'cust2',
        email: 'cust2@example.com',
        displayName: 'Customer 2',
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
      await setDoc(doc(adminDb, 'stores', 'storeSusp'), {
        id: 'storeSusp',
        storeId: 'storeSusp',
        ownerId: 'skSusp',
        name: 'Suspended Store',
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
      await setDoc(doc(adminDb, 'stores', 'store1', 'customers', 'c2'), {
        id: 'c2',
        storeId: 'store1',
        ownerId: 'sk1',
        storeName: 'Store One',
        name: 'Suresh',
        phone: '9876543211',
        aliases: [],
        creditLimit: 5000,
        preferredLanguage: 'hi',
        archived: false,
        linkedUserId: null,
        inviteCode: 'INVOPEN123',
        consentAccepted: false,
        cachedBalance: 200,
        cachedTotalCredit: 200,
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
      await setDoc(doc(adminDb, 'stores', 'store1', 'transactions', 'tx2'), {
        id: 'tx2',
        storeId: 'store1',
        ownerId: 'sk1',
        customerId: 'c2',
        linkedCustomerUid: null,
        type: 'credit',
        amount: 200,
        timestamp: '2026-06-15T11:00:00.000Z',
        mode: 'other',
        description: 'Sugar',
        promiseDate: null,
        status: 'active',
        isReversal: false,
        reversalOf: null,
        reversalReason: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(adminDb, 'users', 'cust1', 'linked_stores', 'store1_c1'), {
        id: 'store1_c1',
        userId: 'cust1',
        storeId: 'store1',
        storeName: 'Store One',
        customerId: 'c1',
        inviteCode: 'INVOLD1234',
        createdAt: new Date(),
      });
      await setDoc(doc(adminDb, 'customer_invites', 'INVOPEN123'), {
        code: 'INVOPEN123',
        storeId: 'store1',
        storeName: 'Store One',
        customerId: 'c2',
        customerName: 'Suresh',
        ownerId: 'sk1',
        phone: '******3211',
        status: 'open',
        redeemedBy: null,
        expiresAt: Timestamp.fromDate(new Date(Date.now() + 86_400_000)),
        consentAccepted: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(adminDb, 'customer_invites', 'INVEXPIRED'), {
        code: 'INVEXPIRED',
        storeId: 'store1',
        storeName: 'Store One',
        customerId: 'c2',
        customerName: 'Suresh',
        ownerId: 'sk1',
        phone: '******3211',
        status: 'open',
        redeemedBy: null,
        expiresAt: Timestamp.fromDate(new Date('2020-01-01T00:00:00.000Z')),
        consentAccepted: false,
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

  it('immediately revokes suspended shopkeeper read, list, and write access', async () => {
    const skSuspDb = testEnv
      .authenticatedContext('skSusp', { email: 'sksusp@kirana.in', email_verified: true })
      .firestore();

    await assertFails(getDoc(doc(skSuspDb, 'stores', 'storeSusp')));
    await assertFails(
      getDocs(query(collection(skSuspDb, 'stores'), where('ownerId', '==', 'skSusp'))),
    );
    await assertFails(
      getDocs(
        query(collection(skSuspDb, 'stores', 'storeSusp', 'customers'), where('ownerId', '==', 'skSusp')),
      ),
    );
    await assertFails(
      getDocs(
        query(collection(skSuspDb, 'stores', 'storeSusp', 'transactions'), where('ownerId', '==', 'skSusp')),
      ),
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

  it('enforces Customer read-only isolation, blocks cross-customer queries, and allows DPDP self-unlink', async () => {
    const custDb = testEnv
      .authenticatedContext('cust1', { email: 'cust1@example.com', email_verified: true })
      .firestore();

    // Linked customer can read their own record and transaction
    await assertSucceeds(getDoc(doc(custDb, 'stores', 'store1', 'customers', 'c1')));
    await assertSucceeds(getDoc(doc(custDb, 'stores', 'store1', 'transactions', 'tx1')));

    // Cannot read another customer's record or transaction in the same store, nor list unfiltered
    await assertFails(getDoc(doc(custDb, 'stores', 'store1', 'customers', 'c2')));
    await assertFails(getDoc(doc(custDb, 'stores', 'store1', 'transactions', 'tx2')));
    await assertFails(getDocs(collection(custDb, 'stores', 'store1', 'customers')));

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

    // Customer can withdraw DPDP consent and unlink themselves cleanly
    const unlinkBatch = writeBatch(custDb);
    unlinkBatch.update(doc(custDb, 'stores', 'store1', 'customers', 'c1'), {
      linkedUserId: null,
      consentAccepted: false,
      consentAt: null,
      updatedAt: serverTimestamp(),
    });
    unlinkBatch.delete(doc(custDb, 'users', 'cust1', 'linked_stores', 'store1_c1'));
    await assertSucceeds(unlinkBatch.commit());
  });

  it('blocks deleting transactions, editing amounts, and forging linkedCustomerUid backfill', async () => {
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
    await assertFails(
      updateDoc(doc(sk1Db, 'stores', 'store1', 'transactions', 'tx2'), {
        linkedCustomerUid: 'cust2',
        updatedAt: serverTimestamp(),
      }),
    );
  });

  it('validates invite expiry, single-use atomic redemption, and owner matching', async () => {
    const sk1Db = testEnv
      .authenticatedContext('sk1', { email: 'sk1@kirana.in', email_verified: true })
      .firestore();
    const sk2Db = testEnv
      .authenticatedContext('sk2', { email: 'sk2@kirana.in', email_verified: true })
      .firestore();
    const cust2Db = testEnv
      .authenticatedContext('cust2', { email: 'cust2@example.com', email_verified: true })
      .firestore();

    const validExpiry = Timestamp.fromDate(new Date(Date.now() + 7 * 86_400_000));
    await assertSucceeds(
      setDoc(doc(sk1Db, 'customer_invites', 'INV12345'), {
        code: 'INV12345',
        storeId: 'store1',
        storeName: 'Store One',
        customerId: 'c1',
        customerName: 'Ramesh',
        ownerId: 'sk1',
        phone: '******3210',
        status: 'open',
        redeemedBy: null,
        expiresAt: validExpiry,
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
        phone: '******3210',
        status: 'open',
        redeemedBy: null,
        expiresAt: validExpiry,
        consentAccepted: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Expired invite redemption fails
    const expBatch = writeBatch(cust2Db);
    expBatch.update(doc(cust2Db, 'customer_invites', 'INVEXPIRED'), {
      status: 'redeemed',
      redeemedBy: 'cust2',
      consentAccepted: true,
      updatedAt: serverTimestamp(),
    });
    await assertFails(expBatch.commit());

    // Valid open invite atomic redemption succeeds once and fails on reuse
    const redeemBatch = writeBatch(cust2Db);
    redeemBatch.update(doc(cust2Db, 'customer_invites', 'INVOPEN123'), {
      status: 'redeemed',
      redeemedBy: 'cust2',
      consentAccepted: true,
      updatedAt: serverTimestamp(),
    });
    redeemBatch.update(doc(cust2Db, 'stores', 'store1', 'customers', 'c2'), {
      linkedUserId: 'cust2',
      consentAccepted: true,
      consentAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
    redeemBatch.set(doc(cust2Db, 'users', 'cust2', 'linked_stores', 'store1_c2'), {
      id: 'store1_c2',
      userId: 'cust2',
      storeId: 'store1',
      storeName: 'Store One',
      customerId: 'c2',
      inviteCode: 'INVOPEN123',
      createdAt: serverTimestamp(),
    });
    await assertSucceeds(redeemBatch.commit());

    const reuseBatch = writeBatch(cust2Db);
    reuseBatch.update(doc(cust2Db, 'customer_invites', 'INVOPEN123'), {
      status: 'redeemed',
      redeemedBy: 'cust2',
      consentAccepted: true,
      updatedAt: serverTimestamp(),
    });
    await assertFails(reuseBatch.commit());
  });

  it('fuzzes rules for unexpected paths, types, extra fields, and numerical/list bounds', async () => {
    const sk1Db = testEnv
      .authenticatedContext('sk1', { email: 'sk1@kirana.in', email_verified: true })
      .firestore();

    // Unknown root collection denied by default
    await assertFails(setDoc(doc(sk1Db, 'secrets', 'doc1'), { foo: 'bar' }));

    // Unexpected extra field on store denied
    await assertFails(
      setDoc(doc(sk1Db, 'stores', 'store-extra'), {
        id: 'store-extra',
        storeId: 'store-extra',
        ownerId: 'sk1',
        name: 'Bad Store',
        address: '',
        phone: '',
        defaultLanguage: 'hi',
        archived: false,
        isAdmin: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );

    // Valid update with up to 10 string aliases succeeds cleanly
    await assertSucceeds(
      updateDoc(doc(sk1Db, 'stores', 'store1', 'customers', 'c1'), {
        aliases: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'शर्मा'],
        updatedAt: serverTimestamp(),
      }),
    );

    // Over-limit aliases (>10) & non-string alias denied
    await assertFails(
      updateDoc(doc(sk1Db, 'stores', 'store1', 'customers', 'c1'), {
        aliases: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11'],
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      updateDoc(doc(sk1Db, 'stores', 'store1', 'customers', 'c1'), {
        aliases: ['valid', 12345],
        updatedAt: serverTimestamp(),
      }),
    );

    // Unbounded monetary amount or wrong type denied
    await assertFails(
      setDoc(doc(sk1Db, 'stores', 'store1', 'transactions', 'tx-huge'), {
        id: 'tx-huge',
        storeId: 'store1',
        ownerId: 'sk1',
        customerId: 'c1',
        type: 'credit',
        amount: 99_999_999,
        timestamp: '2026-06-15T10:00:00.000Z',
        mode: 'other',
        description: 'Huge',
        status: 'active',
        isReversal: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    await assertFails(
      setDoc(doc(sk1Db, 'stores', 'store1', 'transactions', 'tx-str'), {
        id: 'tx-str',
        storeId: 'store1',
        ownerId: 'sk1',
        customerId: 'c1',
        type: 'credit',
        amount: '500',
        timestamp: '2026-06-15T10:00:00.000Z',
        mode: 'other',
        description: 'Wrong type',
        status: 'active',
        isReversal: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
  });
});

