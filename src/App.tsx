import React, { Suspense, lazy, useMemo, useState } from 'react';
import { BarChart3, Clock, Home, Users } from 'lucide-react';
import { CustomerModal } from './components/CustomerModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ManualEntryModal } from './components/ManualEntryModal';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import { PinLockScreen } from './components/PinLockScreen';
import { WhatsAppReminderModal } from './components/WhatsAppReminderModal';
import { getUIStrings } from './config/languages';
import { useLedgerStore } from './hooks/useLedgerStore';
import { useVoiceCapture } from './hooks/useVoiceCapture';
import { computeDashboardMetrics } from './services/ledgerEngine';
import { isBackupDue } from './services/storage';
import type {
  Customer,
  CustomerMetrics,
  LanguageCode,
  TransactionType,
} from './types/ledger';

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

  const navItems: Array<{ id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: ui.navHome, icon: Home },
    { id: 'customers', label: ui.navCustomers, icon: Users },
    { id: 'overdue', label: ui.navOverdue, icon: Clock },
    { id: 'reports', label: ui.navReports, icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-slate-900 flex flex-col">
      <OfflineBanner language={language} />

      {/* Top Navigation Bar (Clean 3-Zone Contract on Desktop, Compact App Bar on Mobile) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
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
              onClick={handleToggleLanguage}
              aria-label="Switch language"
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              {language === 'hi' ? 'EN / हिं' : 'हिं / EN'}
            </button>
          </div>
        </div>
      </header>

      {/* Corrupted localStorage Recovery Notice */}
      {store.corruptionRecovered && (
        <div
          role="alert"
          className="max-w-6xl mx-auto w-full px-4 sm:px-6 pt-4"
        >
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex items-center justify-between gap-3 text-xs text-amber-950">
            <span>
              {language === 'en'
                ? 'Corrupted browser storage was detected and safely reset. Restore from your JSON backup in Reports if needed.'
                : 'खराब स्थानीय डेटा मिला था जिसे सुरक्षित रूप से ठीक कर दिया गया। ज़रूरत हो तो रिपोर्ट्स से JSON बैकअप वापस लाएँ।'}
            </span>
            <button
              type="button"
              onClick={store.dismissCorruptionNotice}
              className="min-h-[36px] px-3 rounded-lg bg-amber-700 text-white font-semibold shrink-0"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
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

      {/* Mobile Fixed Bottom Navigation (<= 15% aggregate sticky height with compact 56px top bar) */}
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

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-semibold shadow-lg"
        >
          {toast}
        </div>
      )}

      {/* Modals */}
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
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <KiranaLedgerApp />
    </ErrorBoundary>
  );
}
