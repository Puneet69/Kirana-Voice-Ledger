import React, { useState } from 'react';
import { Archive, Check, Edit2, Plus, Store as StoreIcon, Trash2, X } from 'lucide-react';
import type { LanguageCode, Store } from '../types/ledger';

interface StoreSwitcherModalProps {
  open: boolean;
  language: LanguageCode;
  stores: Store[];
  activeStoreId: string | null;
  onSelectStore: (storeId: string) => void;
  onCreateStore: (input: {
    name: string;
    address: string;
    phone: string;
    defaultLanguage: LanguageCode;
  }) => Promise<Store>;
  onUpdateStore?: (
    storeId: string,
    patch: { name: string; address: string; phone: string },
  ) => Promise<void>;
  onArchiveOrDeleteStore?: (
    store: Store,
  ) => Promise<{ action: string; message: string }>;
  onClose: () => void;
}

export const StoreSwitcherModal: React.FC<StoreSwitcherModalProps> = ({
  open,
  language,
  stores,
  activeStoreId,
  onSelectStore,
  onCreateStore,
  onUpdateStore,
  onArchiveOrDeleteStore,
  onClose,
}) => {
  const isEn = language === 'en';
  const [showCreate, setShowCreate] = useState(stores.length === 0);
  const [showArchived, setShowArchived] = useState(false);
  const [editingStore, setEditingStore] = useState<Store | null>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  if (!open) return null;

  const visibleStores = stores.filter((s) => (showArchived ? s.archived : !s.archived));
  const archivedCount = stores.filter((s) => s.archived).length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(isEn ? 'Store name is required.' : 'दुकान का नाम लिखें।');
      return;
    }
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const created = await onCreateStore({
        name: name.trim(),
        address: address.trim(),
        phone: phone.trim(),
        defaultLanguage: language,
      });
      onSelectStore(created.id);
      setName('');
      setAddress('');
      setPhone('');
      setShowCreate(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create store.');
    } finally {
      setBusy(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStore || !onUpdateStore) return;
    if (!name.trim()) {
      setError(isEn ? 'Store name is required.' : 'दुकान का नाम लिखें।');
      return;
    }
    setBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      await onUpdateStore(editingStore.id, {
        name: name.trim(),
        address: address.trim(),
        phone: phone.trim(),
      });
      setEditingStore(null);
      setName('');
      setAddress('');
      setPhone('');
      setStatusMsg(isEn ? 'Store details updated.' : 'दुकान की जानकारी अपडेट हो गई।');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update store.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-switcher-title"
    >
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h2 id="store-switcher-title" className="text-lg font-extrabold text-slate-900">
            {isEn ? 'Your Kirana Stores' : 'आपकी किराना दुकानें'}
          </h2>
          {stores.length > 0 && (
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>

        {statusMsg && (
          <p className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs font-medium text-emerald-900">
            {statusMsg}
          </p>
        )}

        {error && (
          <p className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs font-medium text-rose-900">
            {error}
          </p>
        )}

        {archivedCount > 0 && (
          <div className="flex gap-1.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setShowArchived(false)}
              className={`flex-1 min-h-[36px] rounded-lg text-xs font-bold ${
                !showArchived ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {isEn ? 'Active Stores' : 'सक्रिय दुकानें'}
            </button>
            <button
              type="button"
              onClick={() => setShowArchived(true)}
              className={`flex-1 min-h-[36px] rounded-lg text-xs font-bold ${
                showArchived ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {isEn ? `Archived (${archivedCount})` : `आर्काइव (${archivedCount})`}
            </button>
          </div>
        )}

        {visibleStores.length > 0 && (
          <ul className="space-y-2">
            {visibleStores.map((s) => {
              const isActive = s.id === activeStoreId && !s.archived;
              return (
                <li key={s.id} className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={s.archived}
                    onClick={() => {
                      if (s.archived) return;
                      onSelectStore(s.id);
                      onClose();
                    }}
                    className={`flex-1 min-h-[56px] rounded-xl border p-3.5 flex items-center justify-between gap-3 text-left transition-colors ${
                      isActive
                        ? 'bg-teal-50 border-teal-700 text-teal-950'
                        : s.archived
                          ? 'bg-slate-50 border-slate-200 text-slate-600'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <StoreIcon className="w-5 h-5 text-teal-700 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="font-bold text-sm truncate">{s.name}</p>
                        <p className="text-xs text-slate-500 truncate">
                          {s.address || (isEn ? 'Kirana Store' : 'किराना स्टोर')}
                        </p>
                      </div>
                    </div>
                    {isActive && <Check className="w-5 h-5 text-teal-700 shrink-0" aria-hidden="true" />}
                  </button>

                  {onUpdateStore && !s.archived && (
                    <button
                      type="button"
                      aria-label={isEn ? 'Edit store details' : 'दुकान बदलें'}
                      onClick={() => {
                        setShowCreate(false);
                        setEditingStore(s);
                        setName(s.name);
                        setAddress(s.address);
                        setPhone(s.phone);
                        setError(null);
                      }}
                      className="min-h-[48px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 shrink-0"
                    >
                      <Edit2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}

                  {onArchiveOrDeleteStore && (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={
                        s.archived
                          ? isEn
                            ? 'Delete archived store'
                            : 'आर्काइव दुकान हटाएँ'
                          : isEn
                            ? 'Archive store'
                            : 'दुकान आर्काइव करें'
                      }
                      onClick={async () => {
                        setBusy(true);
                        setError(null);
                        setStatusMsg(null);
                        try {
                          const res = await onArchiveOrDeleteStore(s);
                          setStatusMsg(res.message);
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Store action failed.');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="min-h-[48px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 shrink-0 disabled:opacity-50"
                    >
                      {s.archived ? (
                        <Trash2 className="w-4 h-4 text-rose-700" aria-hidden="true" />
                      ) : (
                        <Archive className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {editingStore && (
          <form onSubmit={handleEditSubmit} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {isEn ? 'Edit Store Details' : 'दुकान की जानकारी बदलें'}
            </h3>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isEn ? 'Store Name *' : 'दुकान का नाम *'}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm"
            />
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={isEn ? 'Address / Market (optional)' : 'पता / बाज़ार (वैकल्पिक)'}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={isEn ? 'Store Phone (optional)' : 'दुकान का फोन (वैकल्पिक)'}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-mono-num"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[48px] rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800 disabled:opacity-50"
              >
                {busy ? (isEn ? 'Saving…' : 'सेव हो रहा है…') : isEn ? 'Save Changes' : 'बदलाव सेव करें'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingStore(null);
                  setName('');
                  setAddress('');
                  setPhone('');
                }}
                className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700"
              >
                {isEn ? 'Cancel' : 'रद्द करें'}
              </button>
            </div>
          </form>
        )}

        {!showCreate && !editingStore ? (
          <button
            type="button"
            onClick={() => {
              setName('');
              setAddress('');
              setPhone('');
              setShowCreate(true);
            }}
            className="w-full min-h-[48px] rounded-xl border border-teal-700 text-teal-800 text-sm font-bold inline-flex items-center justify-center gap-2 hover:bg-teal-50"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            {isEn ? 'Add Another Store' : 'नई दुकान जोड़ें'}
          </button>
        ) : showCreate ? (
          <form onSubmit={handleCreate} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {isEn ? 'Create New Store' : 'नई दुकान बनाएँ'}
            </h3>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={isEn ? 'Store Name (e.g. Gupta General Store) *' : 'दुकान का नाम *'}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm"
            />
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={isEn ? 'Address / Market (optional)' : 'पता / बाज़ार (वैकल्पिक)'}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm"
            />
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={isEn ? 'Store Phone (optional)' : 'दुकान का फोन (वैकल्पिक)'}
              className="w-full min-h-[48px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm font-mono-num"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[48px] rounded-xl bg-teal-700 text-white text-sm font-bold hover:bg-teal-800 disabled:opacity-50"
              >
                {busy ? (isEn ? 'Creating…' : 'बन रही है…') : isEn ? 'Create Store' : 'दुकान बनाएँ'}
              </button>
              {stores.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700"
                >
                  {isEn ? 'Cancel' : 'रद्द करें'}
                </button>
              )}
            </div>
          </form>
        ) : null}
      </div>
    </div>
  );
};

