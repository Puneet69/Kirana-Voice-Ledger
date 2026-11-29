import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { User } from 'firebase/auth';
import { describe, expect, it, vi } from 'vitest';
import { AppRouter, ShopkeeperWorkspace } from '../App';
import { AuthProvider, type AuthContextValue } from '../contexts/AuthContext';
import { AdminDashboardPage } from '../pages/AdminDashboardPage';
import { AuthPage } from '../pages/AuthPage';
import { CustomerDashboardPage } from '../pages/CustomerDashboardPage';
import { clearLocalUserCaches } from '../lib/firebase';
import * as firebaseService from '../services/firebaseLedgerService';
import type { Customer, Store, Transaction, UserProfile } from '../types/ledger';

const ADMIN_PROFILE: UserProfile = {
  uid: 'admin-1',
  email: 'puneetgupta11459282@gmail.com',
  displayName: 'Platform Admin',
  role: 'admin',
  status: 'active',
  phone: '',
  approvedBy: 'admin-1',
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

const SHOPKEEPER_PROFILE: UserProfile = {
  uid: 'sk-1',
  email: 'ram@kirana.in',
  displayName: 'Ram Kirana',
  role: 'shopkeeper',
  status: 'active',
  phone: '9876543210',
  approvedBy: 'admin-1',
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

const CUSTOMER_PROFILE: UserProfile = {
  uid: 'cust-user-1',
  email: 'sharma@example.com',
  displayName: 'Ramesh Sharma',
  role: 'customer',
  status: 'active',
  phone: '9876543210',
  approvedBy: null,
  createdAt: '2026-06-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
};

function makeAuthValue(overrides: Partial<AuthContextValue>): AuthContextValue {
  return {
    firebaseUser: { uid: 'u1', email: 'u1@example.com', emailVerified: true } as unknown as User,
    profile: null,
    authLoading: false,
    authError: null,
    needsEmailVerification: false,
    refreshVerification: async () => true,
    resendVerification: async () => undefined,
    signOutUser: async () => undefined,
    clearAuthError: () => undefined,
    ...overrides,
  };
}

describe('Role-Based Routing, Multi-Store Switching & Read-Only Customer Isolation', () => {
  it('routes by role: unverified gate, pending gate, admin, customer, and shopkeeper', async () => {
    // 1. Email verification gate
    const { rerender } = render(
      <AuthProvider
        overrideValue={makeAuthValue({
          needsEmailVerification: true,
          firebaseUser: { uid: 'u1', email: 'verify@example.com', emailVerified: false } as unknown as User,
        })}
      >
        <AppRouter disableLiveSubscriptions />
      </AuthProvider>,
    );
    expect(screen.getByText(/ईमेल सत्यापित|Verify Your Email/i)).toBeInTheDocument();

    // 2. Pending shopkeeper approval gate
    rerender(
      <AuthProvider
        overrideValue={makeAuthValue({
          profile: { ...SHOPKEEPER_PROFILE, status: 'pending' },
        })}
      >
        <AppRouter disableLiveSubscriptions />
      </AuthProvider>,
    );
    expect(screen.getByText(/स्वीकृति बाकी|Approval Pending/i)).toBeInTheDocument();

    // 3. Admin role routes strictly to Admin Panel
    rerender(
      <AuthProvider overrideValue={makeAuthValue({ profile: ADMIN_PROFILE })}>
        <AppRouter disableLiveSubscriptions />
      </AuthProvider>,
    );
    expect(screen.getByText(/एडमिन पैनल|Kirana Admin Panel/i)).toBeInTheDocument();

    // 4. Customer role routes strictly to Read-Only Customer view
    rerender(
      <AuthProvider overrideValue={makeAuthValue({ profile: CUSTOMER_PROFILE })}>
        <AppRouter disableLiveSubscriptions />
      </AuthProvider>,
    );
    expect(screen.getByText(/केवल देखने के लिए|Read-Only Customer View/i)).toBeInTheDocument();

    // 5. Active Shopkeeper role routes to ShopkeeperWorkspace
    rerender(
      <AuthProvider overrideValue={makeAuthValue({ profile: SHOPKEEPER_PROFILE })}>
        <AppRouter disableLiveSubscriptions />
      </AuthProvider>,
    );
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /दुकान बदलें|Switch store/i })).toBeInTheDocument();
    });
  });

  it('Admin can register and approve/suspend shopkeepers with zero ledger visibility', async () => {
    const user = userEvent.setup();
    const pendingSk: UserProfile = {
      uid: 'sk-pending',
      email: 'pending@kirana.in',
      displayName: 'New Mart',
      role: 'shopkeeper',
      status: 'pending',
      phone: '9811112222',
      approvedBy: null,
      createdAt: '2026-06-10T00:00:00.000Z',
      updatedAt: '2026-06-10T00:00:00.000Z',
    };

    const regSpy = vi.spyOn(firebaseService, 'adminRegisterShopkeeper').mockResolvedValue({
      ...SHOPKEEPER_PROFILE,
      uid: 'sk-created',
      email: 'lakshmi@kirana.in',
      displayName: 'Lakshmi Stores',
    });
    const statusSpy = vi
      .spyOn(firebaseService, 'adminUpdateShopkeeperStatus')
      .mockResolvedValue(undefined);

    render(
      <AdminDashboardPage
        profile={ADMIN_PROFILE}
        language="en"
        onToggleLanguage={() => undefined}
        onSignOut={async () => undefined}
        initialUsers={[pendingSk]}
        disableLiveSubscriptions
      />,
    );

    expect(screen.getByText(/Zero-Ledger-Access Admin Isolation Active/i)).toBeInTheDocument();

    // Register new shopkeeper
    await user.type(screen.getByPlaceholderText(/Shopkeeper Name/i), 'Lakshmi Stores');
    await user.type(screen.getByPlaceholderText(/Email Address/i), 'lakshmi@kirana.in');
    await user.type(screen.getByPlaceholderText(/Temporary Password/i), 'Secret123');
    await user.click(screen.getByRole('button', { name: /Register & Activate Shopkeeper/i }));

    await waitFor(() => {
      expect(regSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Lakshmi Stores')).toBeInTheDocument();
    });

    // Approve pending shopkeeper
    const approveBtn = screen.getByRole('button', { name: /Approve/i });
    await user.click(approveBtn);
    await waitFor(() => {
      expect(statusSpy).toHaveBeenCalledWith(pendingSk, 'active', ADMIN_PROFILE);
    });
  });

  it('Shopkeeper switches between multiple stores and keeps customers & balances isolated per store', async () => {
    const user = userEvent.setup();
    const storeA: Store = {
      id: 'store-a',
      storeId: 'store-a',
      ownerId: 'sk-1',
      name: 'Main Market Kirana',
      address: 'Sector 1',
      phone: '9876500001',
      defaultLanguage: 'en',
      archived: false,
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    };
    const storeB: Store = {
      id: 'store-b',
      storeId: 'store-b',
      ownerId: 'sk-1',
      name: 'Station Road Branch',
      address: 'Station Road',
      phone: '9876500002',
      defaultLanguage: 'en',
      archived: false,
      createdAt: '2026-06-02T00:00:00.000Z',
      updatedAt: '2026-06-02T00:00:00.000Z',
    };

    const custA: Customer = {
      id: 'cust-a1',
      storeId: 'store-a',
      ownerId: 'sk-1',
      storeName: 'Main Market Kirana',
      name: 'Alpha Customer',
      phone: '9800000011',
      aliases: [],
      creditLimit: 5000,
      preferredLanguage: 'en',
      archived: false,
      lastReminderAt: null,
      linkedUserId: null,
      inviteCode: null,
      consentAccepted: false,
      consentAt: null,
      cachedBalance: 700,
      cachedTotalCredit: 700,
      cachedTotalPayment: 0,
      createdAt: '2026-06-05T00:00:00.000Z',
    };
    const custB: Customer = {
      id: 'cust-b1',
      storeId: 'store-b',
      ownerId: 'sk-1',
      storeName: 'Station Road Branch',
      name: 'Beta Customer',
      phone: '9800000022',
      aliases: [],
      creditLimit: 5000,
      preferredLanguage: 'en',
      archived: false,
      lastReminderAt: null,
      linkedUserId: null,
      inviteCode: null,
      consentAccepted: false,
      consentAt: null,
      cachedBalance: 1200,
      cachedTotalCredit: 1200,
      cachedTotalPayment: 0,
      createdAt: '2026-06-05T00:00:00.000Z',
    };
    const txA: Transaction = {
      id: 'tx-a1',
      storeId: 'store-a',
      ownerId: 'sk-1',
      customerId: 'cust-a1',
      linkedCustomerUid: null,
      type: 'credit',
      amount: 700,
      timestamp: '2026-06-15T10:00:00.000Z',
      createdAt: '2026-06-15T10:00:00.000Z',
      mode: 'other',
      description: 'Atta',
      promiseDate: null,
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    };
    const txB: Transaction = {
      id: 'tx-b1',
      storeId: 'store-b',
      ownerId: 'sk-1',
      customerId: 'cust-b1',
      linkedCustomerUid: null,
      type: 'credit',
      amount: 1200,
      timestamp: '2026-06-15T10:00:00.000Z',
      createdAt: '2026-06-15T10:00:00.000Z',
      mode: 'other',
      description: 'Rice',
      promiseDate: null,
      status: 'active',
      isReversal: false,
      reversalOf: null,
      reversalReason: null,
    };

    window.localStorage.setItem('kvl_store_cache_cust_v1_sk-1_store-a', JSON.stringify([custA]));
    window.localStorage.setItem('kvl_store_cache_tx_v1_sk-1_store-a', JSON.stringify([txA]));
    window.localStorage.setItem('kvl_store_cache_cust_v1_sk-1_store-b', JSON.stringify([custB]));
    window.localStorage.setItem('kvl_store_cache_tx_v1_sk-1_store-b', JSON.stringify([txB]));

    render(
      <ShopkeeperWorkspace
        profile={SHOPKEEPER_PROFILE}
        language="en"
        onToggleLanguage={() => undefined}
        onSignOut={async () => undefined}
        initialStores={[storeA, storeB]}
        disableLiveSubscriptions
      />,
    );

    // Initially on Store A
    await waitFor(() => {
      expect(screen.getAllByText('Alpha Customer').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.queryByText('Beta Customer')).not.toBeInTheDocument();

    // Switch to Store B via Store Switcher modal
    await user.click(screen.getByRole('button', { name: /Switch store|दुकान बदलें/i }));
    await user.click(await screen.findByRole('button', { name: /Station Road Branch/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Beta Customer').length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.queryByText('Alpha Customer')).not.toBeInTheDocument();
  });

  it('Customer view is strictly read-only across linked stores with no write controls', () => {
    render(
      <CustomerDashboardPage
        profile={CUSTOMER_PROFILE}
        language="en"
        onToggleLanguage={() => undefined}
        onSignOut={async () => undefined}
        disableLiveSubscriptions
        initialLinkedViews={[
          {
            link: {
              id: 'store-a_cust-1',
              userId: 'cust-user-1',
              storeId: 'store-a',
              storeName: 'Main Market Kirana',
              customerId: 'cust-1',
              inviteCode: 'MAIN-123456',
              createdAt: '2026-06-10T00:00:00.000Z',
            },
            customer: {
              id: 'cust-1',
              storeId: 'store-a',
              ownerId: 'sk-1',
              storeName: 'Main Market Kirana',
              name: 'Ramesh Sharma',
              phone: '9876543210',
              aliases: [],
              creditLimit: 5000,
              preferredLanguage: 'en',
              archived: false,
              lastReminderAt: null,
              linkedUserId: 'cust-user-1',
              inviteCode: 'MAIN-123456',
              consentAccepted: true,
              consentAt: '2026-06-10T00:00:00.000Z',
              cachedBalance: 450,
              cachedTotalCredit: 650,
              cachedTotalPayment: 200,
              createdAt: '2026-06-01T00:00:00.000Z',
            },
            transactions: [
              {
                id: 'tx-1',
                storeId: 'store-a',
                ownerId: 'sk-1',
                customerId: 'cust-1',
                linkedCustomerUid: 'cust-user-1',
                type: 'credit',
                amount: 650,
                timestamp: '2026-06-10T10:00:00.000Z',
                createdAt: '2026-06-10T10:00:00.000Z',
                mode: 'other',
                description: 'Sugar & Rice',
                promiseDate: null,
                status: 'active',
                isReversal: false,
                reversalOf: null,
                reversalReason: null,
              },
              {
                id: 'tx-2',
                storeId: 'store-a',
                ownerId: 'sk-1',
                customerId: 'cust-1',
                linkedCustomerUid: 'cust-user-1',
                type: 'payment',
                amount: 200,
                timestamp: '2026-06-12T10:00:00.000Z',
                createdAt: '2026-06-12T10:00:00.000Z',
                mode: 'upi',
                description: 'UPI paid',
                promiseDate: null,
                status: 'active',
                isReversal: false,
                reversalOf: null,
                reversalReason: null,
              },
            ],
          },
        ]}
      />,
    );

    expect(screen.getByText('Read-Only Customer View')).toBeInTheDocument();
    expect(screen.getByText('Main Market Kirana')).toBeInTheDocument();
    expect(screen.getAllByText('₹450').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('Sugar & Rice')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add Customer|Manual Entry|Reverse/i })).toBeNull();
  });

  it('AuthPage displays actionable guidance on auth/operation-not-allowed and offers Google Sign-In across roles', async () => {
    const user = userEvent.setup();
    const err = Object.assign(new Error('Firebase: Error (auth/operation-not-allowed).'), {
      code: 'auth/operation-not-allowed',
    });
    const signInSpy = vi.spyOn(firebaseService, 'signInWithEmail').mockRejectedValue(err);
    const googleSpy = vi
      .spyOn(firebaseService, 'signInWithGoogleRole')
      .mockResolvedValue({ uid: 'sk-google' } as unknown as User);

    render(<AuthPage language="en" onToggleLanguage={() => undefined} />);

    // Shopkeeper tab shows Continue with Google
    const googleBtn = screen.getByRole('button', { name: /Continue with Google/i });
    expect(googleBtn).toBeInTheDocument();

    // Email/Password failure shows friendly Firebase Console guidance
    await user.type(screen.getByLabelText(/Email Address/i), 'shop@kirana.in');
    await user.type(screen.getByLabelText(/Password/i), 'secret123');
    const signInButtons = screen.getAllByRole('button', { name: /^Sign In$/i });
    await user.click(signInButtons[signInButtons.length - 1]);

    await waitFor(() => {
      expect(signInSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByRole('alert')).toHaveTextContent(/Email\/Password sign-in is not enabled yet/i);
      expect(screen.getByRole('alert')).toHaveTextContent(/linen-bazaar-ndrm3/i);
    });

    // Clicking Continue with Google passes shopkeeper roleTab
    await user.click(googleBtn);
    await waitFor(() => {
      expect(googleSpy).toHaveBeenCalledWith(
        expect.objectContaining({ roleTab: 'shopkeeper', mode: 'login' }),
      );
    });
  });

  it('clears user and store localStorage caches on logout to prevent cross-session data leaks', async () => {
    window.localStorage.setItem('kvl_store_cache_cust_v1_sk-1_store-a', '[{"id":"c1"}]');
    window.localStorage.setItem('kvl_active_store_sk-1', 'store-a');
    window.localStorage.setItem('kvl_pending_reg_v1', '{"role":"shopkeeper"}');
    window.localStorage.setItem('kvl_language_pref', 'en');

    await clearLocalUserCaches();

    expect(window.localStorage.getItem('kvl_store_cache_cust_v1_sk-1_store-a')).toBeNull();
    expect(window.localStorage.getItem('kvl_active_store_sk-1')).toBeNull();
    expect(window.localStorage.getItem('kvl_pending_reg_v1')).toBeNull();
    expect(window.localStorage.getItem('kvl_language_pref')).toBe('en');
  });
});
