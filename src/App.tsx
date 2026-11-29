import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  Clock,
  Home,
  LogOut,
  Mic,
  Store as StoreIcon,
  Users,
} from 'lucide-react';
import { CustomerModal } from './components/CustomerModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GeminiLiveVoiceModal } from './components/GeminiLiveVoiceModal';
import { ManualEntryModal } from './components/ManualEntryModal';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import { PinLockScreen } from './components/PinLockScreen';
import { StoreSwitcherModal } from './components/StoreSwitcherModal';
import { WhatsAppReminderModal } from './components/WhatsAppReminderModal';
import { getUIStrings } from './config/languages';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { useFirestoreStoreLedger } from './hooks/useFirestoreStoreLedger';
import { useLedgerStore } from './hooks/useLedgerStore';
import { useVoiceCapture } from './hooks/useVoiceCapture';
import {
  archiveOrDeleteStore,
  createStore,
  subscribeOwnedStores,
  updateStore,
} from './services/firebaseLedgerService';
import { computeDashboardMetrics } from './services/ledgerEngine';
import { isBackupDue } from './services/storage';
import type {
  Customer,
  CustomerMetrics,
  LanguageCode,
  Store,
  TransactionType,
  UserProfile,
} from './types/ledger';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AuthPage } from './pages/AuthPage';
import { CustomerDashboardPage } from './pages/CustomerDashboardPage';

const DashboardPage = lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const CustomersPage = lazy(() =>
  import('./pages/CustomersPage').then((m) => ({ default: m.CustomersPage })),
);
const OverduePage = lazy(() =>
  import('./pages/OverduePage').then((m) => ({ default: m.OverduePage })),
);
const ReportsBackupPage = lazy(() =>
  import('./pages/ReportsBackupPage').then((m) => ({ default: m.ReportsBackupPage })),
);

export type AppTab = 'dashboard' | 'customers' | 'overdue' | 'reports';

interface ShopkeeperWorkspaceProps {
  profile: UserProfile;
  language: LanguageCode;
  onToggleLanguage: () => void;
  onSignOut: () => Promise<void>;
  initialStores?: Store[];
  disableLiveSubscriptions?: boolean;
}

export const ShopkeeperWorkspace: React.FC<ShopkeeperWorkspaceProps> = ({
  profile,
  language: externalLang,
  onToggleLanguage,
  onSignOut,
  initialStores = [],
  disableLiveSubscriptions = false,
}) => {
  const [stores, setStores] = useState<Store[]>(initialStores);
  const [storesLoaded, setStoresLoaded] = useState<boolean>(disableLiveSubscriptions);
  const [activeStoreId, setActiveStoreId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(`kvl_active_store_${profile.uid}`) || initialStores[0]?.id || null;
    } catch {
      return initialStores[0]?.id || null;
    }
  });
  const [storeModalOpen, setStoreModalOpen] = useState(false);
  const [liveModalOpen, setLiveModalOpen] = useState(false);

  useEffect(() => {
    if (disableLiveSubscriptions) return;
    return subscribeOwnedStores(
      profile.uid,
      (liveStores) => {
        setStores(liveStores);
        setStoresLoaded(true);
        setActiveStoreId((curr) => {
          if (curr && liveStores.some((s) => s.id === curr && !s.archived)) return curr;
          return liveStores.find((s) => !s.archived)?.id ?? null;
        });
      },
      () => {
        setStoresLoaded(true);
      },
    );
  }, [profile.uid, disableLiveSubscriptions]);

  useEffect(() => {
    if (!activeStoreId) return;
    try {
      window.localStorage.setItem(`kvl_active_store_${profile.uid}`, activeStoreId);
    } catch {
      // ignore
    }
  }, [activeStoreId, profile.uid]);

  const activeStore = useMemo(
    () => stores.find((s) => s.id === activeStoreId && !s.archived) ?? stores[0] ?? null,
    [stores, activeStoreId],
  );

  const ledger = useFirestoreStoreLedger(
    profile.uid,
    activeStore,
    stores,
    disableLiveSubscriptions,
  );
  const { settings, customers, transactions } = ledger;
  const language: LanguageCode = settings.language || externalLang;
  const ui = getUIStrings(language);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [manualModalState, setManualModalState] = useState<{
    open: boolean;
    customerId?: string;
    type: TransactionType;
  }>({ open: false, type: 'credit' });
  const [whatsAppMetrics, setWhatsAppMetrics] = useState<CustomerMetrics | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const voice = useVoiceCapture(customers, language, settings.enableLlmFallback);

  const dashboardMetrics = useMemo(
    () => computeDashboardMetrics(customers, transactions),
    [customers, transactions],
  );

  const backupDue = useMemo(
    () => isBackupDue(settings.lastBackupAt, transactions.length),
    [settings.lastBackupAt, transactions.length],
  );

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  if (!ledger.isUnlocked) {
    return (
      <PinLockScreen
        language={language}
        shopName={activeStore?.name ?? settings.shopName}
        onVerify={ledger.verifyPin}
      />
    );
  }

  const handleQuickBackup = () => {
    const json = ledger.getBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kirana-ledger-${activeStore?.id ?? 'store'}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(language === 'en' ? 'Backup downloaded.' : 'बैकअप डाउनलोड हो गया।');
  };

  const navItems: Array<{
    id: AppTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: ui.navHome, icon: Home },
    { id: 'customers', label: ui.navCustomers, icon: Users },
    { id: 'overdue', label: ui.navOverdue, icon: Clock },
    { id: 'reports', label: ui.navReports, icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-slate-900 flex flex-col">
      <OfflineBanner language={language} />

      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => {
                setActiveTab('dashboard');
                setSelectedCustomerId(null);
              }}
              className="text-base sm:text-lg font-extrabold tracking-tight text-teal-900 whitespace-nowrap shrink-0"
            >
              {ui.appName}
            </button>

            <button
              type="button"
              onClick={() => setStoreModalOpen(true)}
              aria-label={language === 'en' ? 'Switch store' : 'दुकान बदलें'}
              className="min-h-[40px] px-2.5 rounded-xl border border-teal-200 bg-teal-50 text-teal-900 text-xs font-bold inline-flex items-center gap-1.5 max-w-[160px] sm:max-w-[220px] truncate hover:bg-teal-100"
            >
              <StoreIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {activeStore?.name ?? (language === 'en' ? 'Add Store' : 'दुकान जोड़ें')}
              </span>
              <ChevronDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    if (item.id !== 'customers') setSelectedCustomerId(null);
                  }}
                  className={`min-h-[44px] px-1 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'text-teal-800 border-teal-700'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton language={language} />
            </div>
            <button
              type="button"
              onClick={() => {
                const next = language === 'hi' ? 'en' : 'hi';
                ledger.updateSettings({ language: next });
                onToggleLanguage();
              }}
              aria-label="Switch language"
              className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
            >
              {language === 'hi' ? 'EN / हिं' : 'हिं / EN'}
            </button>
            <button
              type="button"
              onClick={() => void onSignOut()}
              aria-label="Sign out"
              className="min-h-[40px] px-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{language === 'en' ? 'Sign Out' : 'लॉगआउट'}</span>
            </button>
          </div>
        </div>
      </header>

      {ledger.syncError && (
        <div role="alert" className="max-w-6xl mx-auto w-full px-4 sm:px-6 pt-3">
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-center justify-between gap-3 text-xs text-amber-950">
            <span>{ledger.syncError}</span>
            <button
              type="button"
              onClick={ledger.dismissSyncError}
              className="min-h-[32px] px-2.5 rounded-lg bg-amber-800 text-white font-semibold"
            >
              OK
            </button>
          </div>
        </div>
      )}

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10">
        {storesLoaded && !activeStore ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 max-w-lg mx-auto mt-6">
            <StoreIcon className="w-10 h-10 text-teal-800 mx-auto" aria-hidden="true" />
            <h1 className="text-xl font-extrabold text-slate-900">
              {language === 'en' ? 'Create Your First Kirana Store' : 'अपनी पहली किराना दुकान बनाएँ'}
            </h1>
            <p className="text-sm text-slate-600">
              {language === 'en'
                ? 'You can manage one or multiple shops independently from a single shopkeeper login.'
                : 'आप एक ही लॉगिन से एक या एक से अधिक दुकानों का खाता अलग-अलग संभाल सकते हैं।'}
            </p>
            <button
              type="button"
              onClick={() => setStoreModalOpen(true)}
              className="min-h-[48px] px-6 rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800"
            >
              {language === 'en' ? 'Create Store Now' : 'दुकान बनाएँ'}
            </button>
          </div>
        ) : (
          <>
            <div className="mb-4 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500">
                {activeStore?.name ?? settings.shopName} · {ui.tagline}
              </p>
              <span className="text-xs text-slate-500">
                {profile.displayName}
              </span>
            </div>

            <Suspense
              fallback={
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                  {language === 'en' ? 'Loading ledger…' : 'खाता खुल रहा है…'}
                </div>
              }
            >
              {activeTab === 'dashboard' && (
                <DashboardPage
                  language={language}
                  storeName={activeStore?.name}
                  allStoresSummaries={ledger.allStoresSummaries}
                  customers={customers}
                  transactions={transactions}
                  metrics={dashboardMetrics}
                  micMode={settings.micMode}
                  ttsEnabled={settings.ttsEnabled}
                  backupDue={backupDue}
                  voiceStatus={voice.status}
                  interimTranscript={voice.interimTranscript}
                  voiceError={voice.errorMessage}
                  voiceQueue={voice.queue}
                  speechSupport={voice.support}
                  onMicModeChange={(mode) => ledger.updateSettings({ micMode: mode })}
                  onStartListening={voice.startListening}
                  onStopListening={voice.stopListening}
                  onSubmitVoiceText={(txt) => void voice.processTranscript(txt, 1)}
                  onConfirmVoiceTx={(input) => {
                    ledger.addTransaction(input);
                    showToast(
                      language === 'en' ? 'Entry saved to ledger.' : 'एंट्री खाते में सेव हो गई।',
                    );
                  }}
                  onCreateCustomerAndBind={(itemId, custInput) => {
                    const created = ledger.addCustomer(custInput);
                    voice.updateQueueItem(itemId, {
                      match: {
                        status: 'matched',
                        bestMatch: created,
                        candidates: [{ customer: created, score: 1, matchedOn: created.name }],
                        queryName: created.name,
                      },
                    });
                    return created;
                  }}
                  onUpdateVoiceItem={voice.updateQueueItem}
                  onDismissVoiceItem={voice.dismissCurrentQueueItem}
                  onOpenAddCustomer={() => {
                    setEditingCustomer(null);
                    setCustomerModalOpen(true);
                  }}
                  onOpenManualEntry={() => setManualModalState({ open: true, type: 'credit' })}
                  onOpenReports={() => setActiveTab('reports')}
                  onOpenOverdue={() => setActiveTab('overdue')}
                  onOpenCustomer={(id) => {
                    setSelectedCustomerId(id);
                    setActiveTab('customers');
                  }}
                  onOpenWhatsApp={(m) => setWhatsAppMetrics(m)}
                  onUndoLatest={() => {
                    const res = ledger.undoLatest();
                    if (res.undone) {
                      showToast(
                        language === 'en' ? 'Latest entry reversed.' : 'आखिरी एंट्री पलट दी गई।',
                      );
                    }
                  }}
                  onQuickBackup={handleQuickBackup}
                />
              )}

              {activeTab === 'customers' && (
                <CustomersPage
                  language={language}
                  customers={customers}
                  transactions={transactions}
                  selectedCustomerId={selectedCustomerId}
                  onSelectCustomer={setSelectedCustomerId}
                  onAddCustomer={() => {
                    setEditingCustomer(null);
                    setCustomerModalOpen(true);
                  }}
                  onEditCustomer={(cust) => {
                    setEditingCustomer(cust);
                    setCustomerModalOpen(true);
                  }}
                  onOpenManualEntryForCustomer={(customerId, type) =>
                    setManualModalState({ open: true, customerId, type })
                  }
                  onOpenWhatsApp={(m) => setWhatsAppMetrics(m)}
                  onReverseTransaction={(txId, reason) => {
                    ledger.reverseTx(txId, reason);
                    showToast(language === 'en' ? 'Transaction reversed.' : 'एंट्री पलट दी गई।');
                  }}
                  onArchiveOrDeleteCustomer={ledger.archiveOrDeleteCustomer}
                  onGenerateCustomerInvite={ledger.generateInviteForCustomer}
                  hasMoreTransactions={ledger.hasMoreTransactions}
                  loadingMoreTransactions={ledger.loadingMoreTransactions}
                  onLoadMoreTransactions={() => void ledger.loadMoreTransactions()}
                />
              )}

              {activeTab === 'overdue' && (
                <OverduePage
                  language={language}
                  customers={customers}
                  transactions={transactions}
                  onOpenCustomer={(id) => {
                    setSelectedCustomerId(id);
                    setActiveTab('customers');
                  }}
                  onOpenWhatsApp={(m) => setWhatsAppMetrics(m)}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsBackupPage
                  language={language}
                  settings={settings}
                  customers={customers}
                  transactions={transactions}
                  allStoresSummaries={ledger.allStoresSummaries}
                  onRefreshAllStores={ledger.refreshAllStoresSummary}
                  onUpdateSettings={ledger.updateSettings}
                  onExportBackupJson={ledger.getBackupJson}
                  onRestoreBackupJson={ledger.restoreFromBackupJson}
                  onResetToEmpty={ledger.resetToEmpty}
                  onLoadDemoSeed={ledger.loadDemoSeed}
                  onSetPinLock={ledger.setPinLock}
                  onLockNow={ledger.lockApp}
                />
              )}
            </Suspense>
          </>
        )}
      </main>

      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-4 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'customers') setSelectedCustomerId(null);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] ${
                  active ? 'text-teal-800 font-bold' : 'text-slate-500 font-medium'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[11px] leading-tight whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg"
        >
          {toast}
        </div>
      )}

      <StoreSwitcherModal
        open={storeModalOpen}
        language={language}
        stores={stores}
        activeStoreId={activeStore?.id ?? null}
        onSelectStore={(id) => {
          setActiveStoreId(id);
          setSelectedCustomerId(null);
        }}
        onCreateStore={async (input) => {
          const created = await createStore({
            ownerId: profile.uid,
            name: input.name,
            address: input.address,
            phone: input.phone,
            defaultLanguage: input.defaultLanguage,
          });
          setStores((prev) => [...prev, created]);
          return created;
        }}
        onUpdateStore={async (storeId, patch) => {
          await updateStore(storeId, patch);
          setStores((prev) =>
            prev.map((s) => (s.id === storeId ? { ...s, ...patch } : s)),
          );
          showToast(language === 'en' ? 'Store updated.' : 'दुकान अपडेट हो गई।');
        }}
        onArchiveOrDeleteStore={async (store) => {
          const res = await archiveOrDeleteStore(store);
          setStores((prev) => {
            if (res.action === 'deleted') {
              return prev.filter((s) => s.id !== store.id);
            }
            const nextArchived = res.action === 'archived';
            return prev.map((s) =>
              s.id === store.id ? { ...s, archived: nextArchived } : s,
            );
          });
          if (res.action !== 'unarchived' && activeStoreId === store.id) {
            const remaining = stores.find((s) => s.id !== store.id && !s.archived);
            setActiveStoreId(remaining?.id ?? null);
            setSelectedCustomerId(null);
          }
          showToast(res.message);
          return res;
        }}
        onClose={() => setStoreModalOpen(false)}
      />

      <CustomerModal
        open={customerModalOpen}
        language={language}
        existingCustomers={customers}
        editingCustomer={editingCustomer}
        onClose={() => {
          setCustomerModalOpen(false);
          setEditingCustomer(null);
        }}
        onSave={(data) => {
          if (editingCustomer) {
            ledger.updateCustomer(editingCustomer.id, data);
            showToast(language === 'en' ? 'Customer updated.' : 'ग्राहक विवरण अपडेट हुआ।');
          } else {
            const created = ledger.addCustomer(data);
            setSelectedCustomerId(created.id);
            showToast(language === 'en' ? 'Customer added.' : 'नया ग्राहक जुड़ गया।');
          }
        }}
      />

      <ManualEntryModal
        open={manualModalState.open}
        language={language}
        customers={customers}
        transactions={transactions}
        preselectedCustomerId={manualModalState.customerId}
        initialType={manualModalState.type}
        onClose={() => setManualModalState({ open: false, type: 'credit' })}
        onSave={(input) => {
          ledger.addTransaction(input);
          showToast(language === 'en' ? 'Entry saved.' : 'एंट्री सेव हो गई।');
        }}
      />

      <WhatsAppReminderModal
        open={Boolean(whatsAppMetrics)}
        language={language}
        shopName={activeStore?.name ?? settings.shopName}
        metrics={whatsAppMetrics}
        onClose={() => setWhatsAppMetrics(null)}
        onOpenedWhatsApp={(customerId) => {
          ledger.markReminderOpened(customerId);
          showToast(
            language === 'en'
              ? 'WhatsApp link opened. Send message in WhatsApp.'
              : 'WhatsApp खुल गया। भेजने के लिए Send दबाएँ।',
          );
        }}
      />
    </div>
  );
};

// Local standalone ledger (kept for offline unit tests and local fallback)
export function KiranaLedgerApp() {
  const store = useLedgerStore();
  const { settings, customers, transactions } = store;
  const language: LanguageCode = settings.language;
  const ui = getUIStrings(language);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [manualModalState, setManualModalState] = useState<{
    open: boolean;
    customerId?: string;
    type: TransactionType;
  }>({ open: false, type: 'credit' });
  const [whatsAppMetrics, setWhatsAppMetrics] = useState<CustomerMetrics | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [liveModalOpen, setLiveModalOpen] = useState(false);

  const voice = useVoiceCapture(customers, language, settings.enableLlmFallback);

  const dashboardMetrics = useMemo(
    () => computeDashboardMetrics(customers, transactions),
    [customers, transactions],
  );

  const backupDue = useMemo(
    () => isBackupDue(settings.lastBackupAt, transactions.length),
    [settings.lastBackupAt, transactions.length],
  );

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  if (!store.isUnlocked) {
    return (
      <PinLockScreen
        language={language}
        shopName={settings.shopName}
        onVerify={store.verifyPin}
      />
    );
  }

  const handleToggleLanguage = () => {
    store.updateSettings({ language: language === 'hi' ? 'en' : 'hi' });
  };

  const handleQuickBackup = () => {
    const json = store.getBackupJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kirana-ledger-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(language === 'en' ? 'Backup downloaded.' : 'बैकअप डाउनलोड हो गया।');
  };

  const navItems: Array<{
    id: AppTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: ui.navHome, icon: Home },
    { id: 'customers', label: ui.navCustomers, icon: Users },
    { id: 'overdue', label: ui.navOverdue, icon: Clock },
    { id: 'reports', label: ui.navReports, icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-slate-900 flex flex-col">
      <OfflineBanner language={language} />

      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setActiveTab('dashboard');
              setSelectedCustomerId(null);
            }}
            className="text-base sm:text-lg font-extrabold tracking-tight text-emerald-900 whitespace-nowrap shrink-0"
          >
            {ui.appName}
          </button>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    if (item.id !== 'customers') setSelectedCustomerId(null);
                  }}
                  className={`min-h-[44px] px-1 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    active
                      ? 'text-emerald-800 border-emerald-700'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLiveModalOpen(true)}
              className="min-h-[44px] px-3.5 rounded-xl bg-emerald-700 text-white text-xs font-bold hover:bg-emerald-800 inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap shrink-0"
            >
              <Mic className="w-4 h-4" aria-hidden="true" />
              <span>{language === 'en' ? 'Live AI' : 'लाइव एआई'}</span>
            </button>
            <div className="hidden sm:block">
              <PWAInstallButton language={language} />
            </div>
            <button
              type="button"
              onClick={handleToggleLanguage}
              aria-label="Switch language"
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {language === 'hi' ? 'EN / हिं' : 'हिं / EN'}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-10">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-xs font-medium text-slate-500">
            {settings.shopName} · {ui.tagline}
          </p>
        </div>

        <Suspense
          fallback={
            <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
              {language === 'en' ? 'Loading ledger…' : 'खाता खुल रहा है…'}
            </div>
          }
        >
          {activeTab === 'dashboard' && (
            <DashboardPage
              language={language}
              customers={customers}
              transactions={transactions}
              metrics={dashboardMetrics}
              micMode={settings.micMode}
              ttsEnabled={settings.ttsEnabled}
              backupDue={backupDue}
              voiceStatus={voice.status}
              interimTranscript={voice.interimTranscript}
              voiceError={voice.errorMessage}
              voiceQueue={voice.queue}
              speechSupport={voice.support}
              onMicModeChange={(mode) => store.updateSettings({ micMode: mode })}
              onStartListening={voice.startListening}
              onStopListening={voice.stopListening}
              onSubmitVoiceText={(txt) => void voice.processTranscript(txt, 1)}
              onConfirmVoiceTx={(input) => {
                store.addTransaction(input);
                showToast(
                  language === 'en' ? 'Entry saved to ledger.' : 'एंट्री खाते में सेव हो गई।',
                );
              }}
              onCreateCustomerAndBind={(itemId, custInput) => {
                const created = store.addCustomer(custInput);
                voice.updateQueueItem(itemId, {
                  match: {
                    status: 'matched',
                    bestMatch: created,
                    candidates: [{ customer: created, score: 1, matchedOn: created.name }],
                    queryName: created.name,
                  },
                });
                return created;
              }}
              onUpdateVoiceItem={voice.updateQueueItem}
              onDismissVoiceItem={voice.dismissCurrentQueueItem}
              onOpenAddCustomer={() => {
                setEditingCustomer(null);
                setCustomerModalOpen(true);
              }}
              onOpenManualEntry={() => setManualModalState({ open: true, type: 'credit' })}
              onOpenReports={() => setActiveTab('reports')}
              onOpenOverdue={() => setActiveTab('overdue')}
              onOpenCustomer={(id) => {
                setSelectedCustomerId(id);
                setActiveTab('customers');
              }}
              onOpenWhatsApp={(m) => setWhatsAppMetrics(m)}
              onUndoLatest={() => {
                const res = store.undoLatest();
                if (res.undone) {
                  showToast(
                    language === 'en' ? 'Latest entry reversed.' : 'आखिरी एंट्री पलट दी गई।',
                  );
                }
              }}
              onQuickBackup={handleQuickBackup}
            />
          )}

          {activeTab === 'customers' && (
            <CustomersPage
              language={language}
              customers={customers}
              transactions={transactions}
              selectedCustomerId={selectedCustomerId}
              onSelectCustomer={setSelectedCustomerId}
              onAddCustomer={() => {
                setEditingCustomer(null);
                setCustomerModalOpen(true);
              }}
              onEditCustomer={(cust) => {
                setEditingCustomer(cust);
                setCustomerModalOpen(true);
              }}
              onOpenManualEntryForCustomer={(customerId, type) =>
                setManualModalState({ open: true, customerId, type })
              }
              onOpenWhatsApp={(m) => setWhatsAppMetrics(m)}
              onReverseTransaction={(txId, reason) => {
                store.reverseTx(txId, reason);
                showToast(language === 'en' ? 'Transaction reversed.' : 'एंट्री पलट दी गई।');
              }}
              onArchiveOrDeleteCustomer={store.archiveOrDeleteCustomer}
            />
          )}

          {activeTab === 'overdue' && (
            <OverduePage
              language={language}
              customers={customers}
              transactions={transactions}
              onOpenCustomer={(id) => {
                setSelectedCustomerId(id);
                setActiveTab('customers');
              }}
              onOpenWhatsApp={(m) => setWhatsAppMetrics(m)}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsBackupPage
              language={language}
              settings={settings}
              customers={customers}
              transactions={transactions}
              onUpdateSettings={store.updateSettings}
              onExportBackupJson={store.getBackupJson}
              onRestoreBackupJson={store.restoreFromBackupJson}
              onResetToEmpty={store.resetToEmpty}
              onLoadDemoSeed={store.loadDemoSeed}
              onSetPinLock={store.setPinLock}
              onLockNow={store.lockApp}
            />
          )}
        </Suspense>
      </main>

      <nav
        aria-label="Mobile bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-4 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  if (item.id !== 'customers') setSelectedCustomerId(null);
                }}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[48px] ${
                  active ? 'text-emerald-800 font-bold' : 'text-slate-500 font-medium'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[11px] leading-tight whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg"
        >
          {toast}
        </div>
      )}

      <CustomerModal
        open={customerModalOpen}
        language={language}
        existingCustomers={customers}
        editingCustomer={editingCustomer}
        onClose={() => {
          setCustomerModalOpen(false);
          setEditingCustomer(null);
        }}
        onSave={(data) => {
          if (editingCustomer) {
            store.updateCustomer(editingCustomer.id, data);
            showToast(language === 'en' ? 'Customer updated.' : 'ग्राहक विवरण अपडेट हुआ।');
          } else {
            const created = store.addCustomer(data);
            setSelectedCustomerId(created.id);
            showToast(language === 'en' ? 'Customer added.' : 'नया ग्राहक जुड़ गया।');
          }
        }}
      />

      <ManualEntryModal
        open={manualModalState.open}
        language={language}
        customers={customers}
        transactions={transactions}
        preselectedCustomerId={manualModalState.customerId}
        initialType={manualModalState.type}
        onClose={() => setManualModalState({ open: false, type: 'credit' })}
        onSave={(input) => {
          store.addTransaction(input);
          showToast(language === 'en' ? 'Entry saved.' : 'एंट्री सेव हो गई।');
        }}
      />

      <WhatsAppReminderModal
        open={Boolean(whatsAppMetrics)}
        language={language}
        shopName={settings.shopName}
        metrics={whatsAppMetrics}
        onClose={() => setWhatsAppMetrics(null)}
        onOpenedWhatsApp={(customerId) => {
          store.markReminderOpened(customerId);
          showToast(
            language === 'en'
              ? 'WhatsApp link opened. Send message in WhatsApp.'
              : 'WhatsApp खुल गया। भेजने के लिए Send दबाएँ।',
          );
        }}
      />

      <GeminiLiveVoiceModal
        open={liveModalOpen}
        language={language}
        onClose={() => setLiveModalOpen(false)}
        shopName={settings.shopName}
      />
    </div>
  );
}

export function AppRouter({
  disableLiveSubscriptions = false,
}: {
  disableLiveSubscriptions?: boolean;
}) {
  const {
    firebaseUser,
    profile,
    authLoading,
    authError,
    needsEmailVerification,
    refreshVerification,
    resendVerification,
    retryProfileLoad,
    signOutUser,
  } = useAuth();

  const [language, setLanguage] = useState<LanguageCode>('hi');
  const toggleLanguage = () => setLanguage((l) => (l === 'hi' ? 'en' : 'hi'));

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-5 text-sm font-semibold text-slate-700">
          {language === 'en' ? 'Loading Kirana Voice Ledger…' : 'किराना वॉइस लेजर खुल रहा है…'}
        </div>
      </div>
    );
  }

  if (!firebaseUser || needsEmailVerification) {
    return (
      <AuthPage
        language={language}
        onToggleLanguage={toggleLanguage}
        needsEmailVerification={needsEmailVerification}
        pendingEmail={firebaseUser?.email ?? null}
        authError={authError}
        onRefreshVerification={refreshVerification}
        onResendVerification={resendVerification}
        onSignOut={signOutUser}
      />
    );
  }

  if (!profile) {
    return (
      <AuthPage
        language={language}
        onToggleLanguage={toggleLanguage}
        signedInEmail={firebaseUser.email ?? null}
        authError={authError}
        onRetryProfile={retryProfileLoad}
        onSignOut={signOutUser}
      />
    );
  }

  if (profile.status === 'pending' || profile.status === 'suspended') {
    return (
      <AuthPage
        language={language}
        onToggleLanguage={toggleLanguage}
        pendingEmail={profile.email}
        accountStatusGate={profile.status}
        onSignOut={signOutUser}
      />
    );
  }

  if (profile.role === 'admin') {
    return (
      <AdminDashboardPage
        profile={profile}
        language={language}
        onToggleLanguage={toggleLanguage}
        onSignOut={signOutUser}
        disableLiveSubscriptions={disableLiveSubscriptions}
      />
    );
  }

  if (profile.role === 'customer') {
    return (
      <CustomerDashboardPage
        profile={profile}
        language={language}
        onToggleLanguage={toggleLanguage}
        onSignOut={signOutUser}
        disableLiveSubscriptions={disableLiveSubscriptions}
      />
    );
  }

  return (
    <ShopkeeperWorkspace
      profile={profile}
      language={language}
      onToggleLanguage={toggleLanguage}
      onSignOut={signOutUser}
      disableLiveSubscriptions={disableLiveSubscriptions}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
