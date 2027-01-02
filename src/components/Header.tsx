import { useEffect, useRef, useState } from 'react';
import {
  Briefcase,
  Check,
  Cloud,
  Download,
  LogOut,
  Menu,
  Pencil,
  Plus,
  Search,
  Target,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  ActiveView,
  ALL_ACCOUNTS_KEY,
  CashFlowRecord,
  CashFlowType,
  CurrencyCode,
  DrawdownMode,
  InstrumentSpec,
  JournalGoals,
  PropAccount,
  SyncStatus,
} from '../types';
import {
  COMMON_IFX_TEMPLATES,
  computeCashFlowSummary,
  CURRENCY_SYMBOLS,
  formatCurrency,
  formatShortDate,
  formatSignedCurrency,
} from '../utils/analytics';
import {
  isSupabaseConfigured,
  signInWithSupabaseEmail,
  signInWithSupabaseGoogle,
  signOutSupabase,
  signUpWithSupabaseEmail,
  SupabaseAuthUser,
} from '../utils/supabase';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  onLogNewTrade: () => void;
  accounts: PropAccount[];
  activeAccountId: string;
  onSwitchAccount: (accountId: string) => void;
  onCreateAccount: (account: Omit<PropAccount, 'id'>) => void;
  onUpdateAccount: (account: PropAccount) => void;
  onDeleteAccount: (accountId: string) => void;
  customInstruments: InstrumentSpec[];
  onAddCustomInstrument: (inst: InstrumentSpec) => void;
  onDeleteCustomInstrument: (symbol: string) => void;
  cashFlows: CashFlowRecord[];
  activeCurrency: CurrencyCode;
  onAddCashFlow: (cf: Omit<CashFlowRecord, 'id'>) => void;
  onDeleteCashFlow: (cf: CashFlowRecord) => void;
  cloudUser: SupabaseAuthUser | null;
  cloudSyncBusy: boolean;
  onCloudPull: () => Promise<void>;
  onCloudPush: () => Promise<void>;
  onNotify: (message: string) => void;
  onOpenPalette?: () => void;
  modalRequest?: { tab: 'accounts' | 'instruments' | 'cashflow' | 'cloud'; nonce: number } | null;
  writeAccountId?: string;
  activeGoals?: JournalGoals;
  goalsProgress?: {
    weekR: number;
    monthR: number;
    weekTrades: number;
    winRatePct: number;
    compliancePct: number;
  };
  onSaveGoals?: (goals: JournalGoals) => void;
  syncStatus?: SyncStatus;
  lastSyncedAt?: string | null;
  lastPayloadBytes?: number | null;
  autoSyncEnabled?: boolean;
  onToggleAutoSync?: (enabled: boolean) => void;
  syncError?: string | null;
  syncMessage?: string | null;
}

const NAV_ITEMS: Array<{ id: ActiveView; label: string; shortLabel?: string }> = [
  { id: 'trade-log', label: 'Trade Log', shortLabel: 'Log' },
  { id: 'performance', label: 'Performance & Edge', shortLabel: 'Performance' },
  { id: 'edge-lab', label: 'Edge Lab', shortLabel: 'Edge Lab' },
  { id: 'risk-simulator', label: 'Risk Simulator', shortLabel: 'Simulator' },
  { id: 'setup-checklist', label: 'Setup Checklist', shortLabel: 'Checklist' },
  { id: 'watchlist', label: 'Watchlist', shortLabel: 'Watchlist' },
  { id: 'elder-diary', label: 'Elder Diary', shortLabel: 'Diary' },
];

export function Header({
  activeView,
  onNavigate,
  onLogNewTrade,
  accounts,
  activeAccountId,
  onSwitchAccount,
  onCreateAccount,
  onUpdateAccount,
  onDeleteAccount,
  customInstruments,
  onAddCustomInstrument,
  onDeleteCustomInstrument,
  cashFlows,
  activeCurrency,
  onAddCashFlow,
  onDeleteCashFlow,
  cloudUser,
  cloudSyncBusy,
  onCloudPull,
  onCloudPush,
  onNotify,
  onOpenPalette,
  modalRequest,
  writeAccountId,
  activeGoals,
  goalsProgress,
  onSaveGoals,
  syncStatus = 'idle',
  lastSyncedAt = null,
  lastPayloadBytes = null,
  autoSyncEnabled = true,
  onToggleAutoSync,
  syncError = null,
  syncMessage = null,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountsModalOpen, setAccountsModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<'accounts' | 'instruments' | 'cashflow' | 'cloud'>('accounts');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [editingAccount, setEditingAccount] = useState<PropAccount | null>(null);
  const [newName, setNewName] = useState('');
  const [newBroker, setNewBroker] = useState('iFOREX');
  const [newPhase, setNewPhase] = useState<PropAccount['phase']>('Challenge');
  const [newCurrency, setNewCurrency] = useState<CurrencyCode>('USD');
  const [newEquity, setNewEquity] = useState(100000);
  const [newDrawdownMode, setNewDrawdownMode] = useState<DrawdownMode>('static');

  // Custom instrument draft
  const [instSymbol, setInstSymbol] = useState('');
  const [instName, setInstName] = useState('');
  const [instClass, setInstClass] = useState<InstrumentSpec['assetClass']>('CFD');
  const [instPointVal, setInstPointVal] = useState(1);
  const [instUnit, setInstUnit] = useState<InstrumentSpec['unitLabel']>('contracts');
  const [instEntry, setInstEntry] = useState(100);
  const [instStopDist, setInstStopDist] = useState(2);
  const [instDecimals, setInstDecimals] = useState(2);

  // Cash flow draft
  const [cfDate, setCfDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [cfType, setCfType] = useState<CashFlowType>('Deposit');
  const [cfAmount, setCfAmount] = useState('');
  const [cfNote, setCfNote] = useState('');

  // Goals draft
  const [goalDraft, setGoalDraft] = useState<JournalGoals | null>(activeGoals ?? null);

  useEffect(() => {
    if (activeGoals) {
      setGoalDraft(activeGoals);
    }
  }, [activeGoals]);

  useEffect(() => {
    if (modalRequest) {
      setModalTab(modalRequest.tab);
      setAccountsModalOpen(true);
    }
  }, [modalRequest]);

  const effectiveWriteAccountId =
    writeAccountId || (activeAccountId === ALL_ACCOUNTS_KEY ? accounts[0]?.id || 'main' : activeAccountId);

  const cashFlowSummary = computeCashFlowSummary(cashFlows);

  const toggleBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mobileOpen && !accountsModalOpen) return;
    if (mobileOpen) closeBtnRef.current?.focus();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (accountsModalOpen) {
          setAccountsModalOpen(false);
          setEditingAccount(null);
        }
        if (mobileOpen) {
          setMobileOpen(false);
          toggleBtnRef.current?.focus();
        }
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [mobileOpen, accountsModalOpen]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreateAccount({
      name: trimmed,
      brokerName: newBroker.trim() || 'iFOREX',
      phase: newPhase,
      currency: newCurrency,
      accountEquity: Math.max(1000, newEquity || 100000),
      defaultRiskPct: 1.0,
      tradeCapPct: 2.0,
      monthlyCapPct: 6.0,
      dailyLossLimitPct: 5.0,
      maxDrawdownLimitPct: 10.0,
      drawdownMode: newDrawdownMode,
      profitTargetPct: newPhase === 'Challenge' ? 8.0 : 10.0,
      minTradingDays: 4,
      consistencyRulePct: 40,
      equityBasis: 'compounding',
      displayUnit: 'R',
      ruinThresholdPct: 20.0,
    });
    setNewName('');
    setAccountsModalOpen(false);
  };

  const handleSaveEditAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAccount || !editingAccount.name.trim()) return;
    onUpdateAccount({
      ...editingAccount,
      name: editingAccount.name.trim(),
      brokerName: editingAccount.brokerName.trim() || 'iFOREX',
    });
    setEditingAccount(null);
  };

  const handleAddInstrumentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sym = instSymbol.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!sym) return;
    onAddCustomInstrument({
      symbol: sym,
      name: instName.trim() || sym,
      assetClass: instClass,
      pointValue: Math.max(0.01, instPointVal || 1),
      unitLabel: instUnit,
      defaultEntry: instEntry > 0 ? instEntry : 100,
      defaultStopDist: instStopDist > 0 ? instStopDist : 1,
      decimals: Math.max(0, Math.min(5, Math.round(instDecimals))),
      isCustom: true,
    });
    setInstSymbol('');
    setInstName('');
  };

  const handleAddCashFlowSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(cfAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    onAddCashFlow({
      accountId: effectiveWriteAccountId,
      date: cfDate || new Date().toISOString().slice(0, 10),
      type: cfType,
      amount: Number(amount.toFixed(2)),
      note: cfNote.trim(),
    });
    setCfAmount('');
    setCfNote('');
  };

  const handleSaveGoalsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalDraft || !onSaveGoals) return;
    onSaveGoals({
      ...goalDraft,
      accountId: effectiveWriteAccountId,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleCloudEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const email = authEmail.trim();
    if (!email || authPassword.length < 6) {
      setAuthError('Enter a valid email and a password of at least 6 characters.');
      return;
    }
    setAuthBusy(true);
    try {
      if (authMode === 'signin') {
        const res = await signInWithSupabaseEmail(email, authPassword);
        if (!res.ok) {
          setAuthError(res.error || 'Unable to sign in.');
        } else {
          setAuthPassword('');
          onNotify(`Signed in to cloud sync as ${res.data?.email ?? email}.`);
        }
      } else {
        const res = await signUpWithSupabaseEmail(email, authPassword);
        if (!res.ok) {
          setAuthError(res.error || 'Unable to create account.');
        } else if (res.data?.needsConfirmation) {
          setAuthPassword('');
          onNotify('Check your inbox to confirm your email before signing in.');
        } else {
          setAuthPassword('');
          onNotify(`Account created and signed in as ${email}.`);
        }
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCloudGoogle = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await signInWithSupabaseGoogle();
      if (!res.ok) setAuthError(res.error || 'Google sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCloudSignOut = async () => {
    setAuthBusy(true);
    try {
      const res = await signOutSupabase();
      if (!res.ok) {
        onNotify(res.error || 'Sign-out failed.');
      } else {
        onNotify('Signed out of cloud sync. Local journal data remains on this device.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleNavClick = (view: ActiveView) => {
    onNavigate(view);
    if (mobileOpen) {
      setMobileOpen(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant">
        <div className="max-w-[1440px] mx-auto px-gutter-md md:px-page-margin h-16 flex items-center justify-between gap-gutter-md">
          {/* Brand Mark */}
          <button
            type="button"
            onClick={() => handleNavClick('performance')}
            className="flex items-center gap-gutter-sm text-light-on-surface focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary rounded-sm whitespace-nowrap shrink-0"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              className="text-light-primary shrink-0"
            >
              <rect x="2" y="2" width="20" height="20" stroke="currentColor" strokeWidth="1.5" />
              <line x1="12" y1="2" x2="12" y2="22" stroke="currentColor" strokeWidth="1" />
              <line x1="2" y1="12" x2="22" y2="12" stroke="currentColor" strokeWidth="1" />
              <polyline points="5,16 9,11 13,13 19,6" stroke="currentColor" strokeWidth="1.75" fill="none" />
            </svg>
            <span className="font-headline text-title-lg text-light-on-surface whitespace-nowrap">
              Meridian Ledger
            </span>
          </button>

          {/* Centered Primary Navigation Links */}
          <nav aria-label="Primary navigation" className="hidden lg:flex items-center gap-gutter-sm xl:gap-gutter-md 2xl:gap-gutter-lg h-full">
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`h-full inline-flex items-center border-b-2 transition-colors duration-100 ease-out whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-light-primary ${
                    isActive
                      ? 'border-light-primary text-light-primary'
                      : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  <span className="font-label text-label-lg xl:hidden">
                    {item.shortLabel ?? item.label}
                  </span>
                  <span className="font-label text-label-lg hidden xl:inline">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Account Switcher, Command Palette, Workspace/Capital, PWA Install, Primary Action & Mobile Toggle */}
          <div className="flex items-center gap-gutter-xs sm:gap-gutter-sm shrink-0">
            <PWAInstallButton />
            {onOpenPalette && (
              <button
                type="button"
                onClick={onOpenPalette}
                aria-label="Open command palette"
                title="Jump to view, account, or trade (⌘K / Ctrl+K)"
                className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 bg-light-surface-container-low text-light-on-surface-variant border border-light-outline-variant rounded-sm hover:text-light-on-surface hover:border-light-primary transition-colors duration-100 ease-out"
              >
                <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden 2xl:inline font-mono text-[11px]">⌘K</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setModalTab('cashflow');
                setAccountsModalOpen(true);
              }}
              aria-label="Open workspace configuration, cash flow, goals, and cloud sync"
              title="Workspace Config: Cash Flow, Goals, Accounts & Cloud Sync"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 bg-light-surface-container-low text-light-on-surface border border-light-outline-variant rounded-sm hover:border-light-primary hover:text-light-primary transition-colors duration-100 ease-out whitespace-nowrap shrink-0"
            >
              <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline font-label text-label-sm uppercase">
                Capital
              </span>
            </button>
            <div className="hidden xl:inline-flex items-center gap-1 px-2 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
              <Briefcase className="w-3.5 h-3.5 text-light-on-surface-variant shrink-0" aria-hidden="true" />
              <select
                value={activeAccountId}
                onChange={(e) => {
                  if (e.target.value === '__manage__') {
                    setModalTab('accounts');
                    setAccountsModalOpen(true);
                  } else {
                    onSwitchAccount(e.target.value);
                  }
                }}
                aria-label="Active trading account"
                className="bg-transparent font-mono text-mono-sm text-light-on-surface focus:outline-none cursor-pointer max-w-[155px]"
              >
                <option value={ALL_ACCOUNTS_KEY}>All Accounts (Combined)</option>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
                <option value="__manage__">+ Manage Accounts…</option>
              </select>
            </div>

            <button
              type="button"
              onClick={onLogNewTrade}
              aria-label="Log New Trade"
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-sm sm:px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary border border-light-primary rounded-sm hover:bg-light-primary-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors duration-100 ease-out whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline font-label text-label-lg whitespace-nowrap">
                Log New Trade
              </span>
            </button>
            <button
              ref={toggleBtnRef}
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary transition-colors duration-100 ease-out"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            onClick={() => {
              setMobileOpen(false);
              toggleBtnRef.current?.focus();
            }}
            className="fixed inset-0 bg-light-on-surface/20"
            aria-hidden="true"
          />
          <nav
            id="mobile-nav-drawer"
            aria-label="Mobile navigation"
            className="fixed inset-y-0 right-0 w-72 max-w-[85vw] overflow-y-auto bg-light-surface-container-lowest border-l border-light-outline-variant flex flex-col justify-between p-gutter-lg z-50"
          >
            <div className="flex flex-col gap-gutter-md">
              <div className="flex items-center justify-between pb-gutter-sm border-b border-light-outline-variant">
                <span className="font-mono text-mono-sm uppercase text-light-on-surface-variant tracking-wider">
                  Navigation
                </span>
                <button
                  ref={closeBtnRef}
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    toggleBtnRef.current?.focus();
                  }}
                  aria-label="Close navigation menu"
                  className="inline-flex items-center justify-center w-8 h-8 bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary"
                >
                  <X className="w-[18px] h-[18px]" aria-hidden="true" />
                </button>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                {NAV_ITEMS.map((item) => {
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      aria-current={isActive ? 'page' : undefined}
                      className={`w-full text-left px-gutter-md py-gutter-sm border-l-2 transition-colors duration-100 ease-out ${
                        isActive
                          ? 'border-light-primary bg-light-surface-container-low text-light-primary'
                          : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container-low'
                      }`}
                    >
                      <span className="font-label text-label-lg">{item.label}</span>
                    </button>
                  );
                })}
                <div className="pt-gutter-sm mt-gutter-sm border-t border-light-outline-variant flex flex-col gap-1">
                  <span className="px-gutter-md font-label text-label-sm uppercase text-light-on-surface-variant">
                    Account
                  </span>
                  <div className="px-gutter-md flex items-center gap-2">
                    <select
                      value={activeAccountId}
                      onChange={(e) => {
                        if (e.target.value === '__manage__') {
                          setMobileOpen(false);
                          setModalTab('accounts');
                          setAccountsModalOpen(true);
                        } else {
                          onSwitchAccount(e.target.value);
                        }
                      }}
                      aria-label="Active trading account"
                      className="flex-1 px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                    >
                      <option value={ALL_ACCOUNTS_KEY}>All Accounts (Combined)</option>
                      {accounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name} ({acc.currency})
                        </option>
                      ))}
                      <option value="__manage__">+ Manage Accounts…</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      onNavigate('rulebook');
                    }}
                    className="mx-gutter-md mt-2 px-3 py-1.5 text-left bg-light-surface-container-low border border-light-outline-variant rounded-sm font-label text-label-sm uppercase text-light-on-surface-variant hover:text-light-primary"
                  >
                    Trading Rulebook
                  </button>
                </div>
              </div>
            </div>
            <div className="flex flex-col gap-gutter-sm pt-gutter-md border-t border-light-outline-variant">
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onLogNewTrade();
                }}
                className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary border border-light-primary rounded-sm hover:bg-light-primary-container transition-colors"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span className="font-label text-label-lg whitespace-nowrap">Log New Trade</span>
              </button>
              <span className="font-mono text-mono-sm text-light-on-surface-variant text-center">
                MERIDIAN LEDGER · RESEARCH JOURNAL
              </span>
            </div>
          </nav>
        </div>
      )}

      {/* Manage Prop-Firm Accounts & Custom Instruments Modal */}
      {accountsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-light-on-surface/35"
            onClick={() => {
              setAccountsModalOpen(false);
              setEditingAccount(null);
            }}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Manage accounts and instruments"
            className="relative z-10 w-full max-w-2xl max-h-[86vh] bg-light-surface-container-lowest border border-light-outline-variant rounded-sm flex flex-col overflow-hidden"
          >
            <div className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex items-center justify-between gap-2">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface">
                  Workspace Configuration
                </h2>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Manage prop-firm accounts, phase promotions, and custom iFOREX/CFD instruments.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAccountsModalOpen(false);
                  setEditingAccount(null);
                }}
                aria-label="Close configuration dialog"
                className="w-8 h-8 inline-flex items-center justify-center border border-light-outline-variant rounded-sm hover:bg-light-surface-container-low"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="px-gutter-lg pt-gutter-sm border-b border-light-outline-variant flex gap-2 bg-light-surface-container-low">
              <button
                type="button"
                onClick={() => setModalTab('accounts')}
                className={`px-3 py-2 border-b-2 font-label text-label-sm uppercase transition-colors ${
                  modalTab === 'accounts'
                    ? 'border-light-primary text-light-primary'
                    : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Accounts ({accounts.length})
              </button>
              <button
                type="button"
                onClick={() => setModalTab('instruments')}
                className={`px-3 py-2 border-b-2 font-label text-label-sm uppercase transition-colors whitespace-nowrap ${
                  modalTab === 'instruments'
                    ? 'border-light-primary text-light-primary'
                    : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Instruments ({customInstruments.length})
              </button>
              <button
                type="button"
                onClick={() => setModalTab('cashflow')}
                className={`px-3 py-2 border-b-2 font-label text-label-sm uppercase transition-colors whitespace-nowrap ${
                  modalTab === 'cashflow'
                    ? 'border-light-primary text-light-primary'
                    : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Cash Flow ({cashFlows.length})
              </button>
              <button
                type="button"
                onClick={() => setModalTab('cloud')}
                className={`inline-flex items-center gap-1.5 px-3 py-2 border-b-2 font-label text-label-sm uppercase transition-colors whitespace-nowrap ${
                  modalTab === 'cloud'
                    ? 'border-light-primary text-light-primary'
                    : 'border-transparent text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                Cloud Sync
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-gutter-lg flex flex-col gap-gutter-md">
              {modalTab === 'accounts' ? (
                <>
                  <div className="flex flex-col gap-gutter-xs">
                    {accounts.map((acc) => {
                      const isActive = acc.id === activeAccountId;
                      const sym = CURRENCY_SYMBOLS[acc.currency] || '$';
                      const isEditing = editingAccount?.id === acc.id;

                      if (isEditing && editingAccount) {
                        return (
                          <form
                            key={acc.id}
                            onSubmit={handleSaveEditAccount}
                            className="p-gutter-sm border border-light-primary bg-light-secondary-container/25 rounded-sm flex flex-col gap-2"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                required
                                value={editingAccount.name}
                                onChange={(e) =>
                                  setEditingAccount({ ...editingAccount, name: e.target.value })
                                }
                                placeholder="Account name"
                                className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-body text-body-md"
                              />
                              <input
                                type="text"
                                value={editingAccount.brokerName}
                                onChange={(e) =>
                                  setEditingAccount({
                                    ...editingAccount,
                                    brokerName: e.target.value,
                                  })
                                }
                                placeholder="Broker / Firm"
                                className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                              />
                              <select
                                value={editingAccount.phase}
                                onChange={(e) =>
                                  setEditingAccount({
                                    ...editingAccount,
                                    phase: e.target.value as PropAccount['phase'],
                                  })
                                }
                                className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                              >
                                <option value="Challenge">Challenge</option>
                                <option value="Funded">Funded</option>
                                <option value="Personal">Personal</option>
                              </select>
                              <select
                                value={editingAccount.drawdownMode}
                                onChange={(e) =>
                                  setEditingAccount({
                                    ...editingAccount,
                                    drawdownMode: e.target.value as DrawdownMode,
                                  })
                                }
                                className="px-2 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                              >
                                <option value="static">Static DD</option>
                                <option value="trailing">Trailing DD</option>
                              </select>
                            </div>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingAccount(null)}
                                className="px-2.5 py-1 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-sm"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-light-primary text-light-on-primary rounded-sm font-label text-label-sm"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                Save
                              </button>
                            </div>
                          </form>
                        );
                      }

                      return (
                        <div
                          key={acc.id}
                          className={`p-gutter-sm border rounded-sm flex items-center justify-between gap-2 ${
                            isActive
                              ? 'bg-light-secondary-container/40 border-light-primary'
                              : 'bg-light-surface-container-low border-light-outline-variant'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onSwitchAccount(acc.id);
                              setAccountsModalOpen(false);
                            }}
                            className="flex-1 text-left flex flex-col gap-0.5"
                          >
                            <span className="font-label text-label-lg text-light-on-surface">
                              {acc.name}{' '}
                              <span className="font-mono text-mono-sm text-light-primary">
                                · {acc.phase}
                              </span>
                            </span>
                            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                              {acc.brokerName} · {sym}
                              {acc.accountEquity.toLocaleString()} {acc.currency} · {acc.drawdownMode} DD
                            </span>
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingAccount({ ...acc })}
                              aria-label={`Edit account ${acc.name}`}
                              className="p-1.5 text-light-on-surface-variant hover:text-light-primary rounded-sm"
                            >
                              <Pencil className="w-4 h-4" aria-hidden="true" />
                            </button>
                            {accounts.length > 1 && (
                              <button
                                type="button"
                                onClick={() => onDeleteAccount(acc.id)}
                                aria-label={`Delete account ${acc.name}`}
                                className="p-1.5 text-light-on-surface-variant hover:text-light-error rounded-sm"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <form
                    onSubmit={handleCreateSubmit}
                    className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm"
                  >
                    <span className="font-label text-label-sm uppercase text-light-primary">
                      Add New Account
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Account Name
                        </span>
                        <input
                          type="text"
                          required
                          value={newName}
                          onChange={(e) => setNewName(e.target.value)}
                          placeholder="iFOREX Phase 1 Challenge"
                          className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Broker / Firm
                        </span>
                        <input
                          type="text"
                          value={newBroker}
                          onChange={(e) => setNewBroker(e.target.value)}
                          className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Phase
                        </span>
                        <select
                          value={newPhase}
                          onChange={(e) => setNewPhase(e.target.value as PropAccount['phase'])}
                          className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                        >
                          <option value="Challenge">Challenge</option>
                          <option value="Funded">Funded</option>
                          <option value="Personal">Personal</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Currency
                        </span>
                        <select
                          value={newCurrency}
                          onChange={(e) => setNewCurrency(e.target.value as CurrencyCode)}
                          className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                        >
                          <option value="USD">USD ($)</option>
                          <option value="GBP">GBP (£)</option>
                          <option value="EUR">EUR (€)</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Starting Equity
                        </span>
                        <input
                          type="number"
                          min={1000}
                          step={1000}
                          value={newEquity}
                          onChange={(e) => setNewEquity(Number(e.target.value) || 100000)}
                          className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Drawdown Mode
                        </span>
                        <select
                          value={newDrawdownMode}
                          onChange={(e) => setNewDrawdownMode(e.target.value as DrawdownMode)}
                          className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                        >
                          <option value="static">Static DD</option>
                          <option value="trailing">Trailing DD</option>
                        </select>
                      </label>
                    </div>
                    <div className="flex justify-end pt-1">
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        Create Account
                      </button>
                    </div>
                  </form>
                </>
              ) : modalTab === 'instruments' ? (
                <>
                  {/* Quick iFOREX / CFD Presets */}
                  <div className="flex flex-col gap-2">
                    <span className="font-label text-label-sm uppercase text-light-primary">
                      Quick-Add iFOREX &amp; CFD Presets
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {COMMON_IFX_TEMPLATES.map((tpl) => {
                        const exists = customInstruments.some(
                          (c) => c.symbol.toUpperCase() === tpl.symbol
                        );
                        return (
                          <button
                            key={tpl.symbol}
                            type="button"
                            disabled={exists}
                            onClick={() => onAddCustomInstrument(tpl)}
                            className={`px-2.5 py-1 rounded-sm border font-mono text-mono-sm transition-colors ${
                              exists
                                ? 'bg-success-container text-success border-success/30 cursor-default'
                                : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary'
                            }`}
                          >
                            {exists ? `✓ ${tpl.symbol}` : `+ ${tpl.symbol}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Active Custom Instruments */}
                  <div className="flex flex-col gap-1.5">
                    <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                      Added Custom Instruments ({customInstruments.length})
                    </span>
                    {customInstruments.length === 0 ? (
                      <p className="font-body text-xs text-light-on-surface-variant">
                        Built-ins include ES, NQ, CL, GC, AAPL, NVDA, MSFT, and EURUSD. Add any
                        extra pairs or CFDs here for accurate sizing and CSV mapping.
                      </p>
                    ) : (
                      customInstruments.map((inst) => (
                        <div
                          key={inst.symbol}
                          className="p-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm flex items-center justify-between gap-2"
                        >
                          <div className="flex flex-col">
                            <span className="font-mono text-mono-sm font-semibold text-light-on-surface">
                              {inst.symbol}{' '}
                              <span className="font-normal text-light-on-surface-variant">
                                · {inst.name}
                              </span>
                            </span>
                            <span className="font-mono text-[11px] text-light-on-surface-variant tabular-nums">
                              {inst.assetClass} · {inst.pointValue}/pt · {inst.decimals} dec ·{' '}
                              {inst.unitLabel}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteCustomInstrument(inst.symbol)}
                            aria-label={`Delete custom instrument ${inst.symbol}`}
                            className="p-1.5 text-light-on-surface-variant hover:text-light-error rounded-sm"
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Custom Instrument Form */}
                  <form
                    onSubmit={handleAddInstrumentSubmit}
                    className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm"
                  >
                    <span className="font-label text-label-sm uppercase text-light-primary">
                      Add Custom Symbol
                    </span>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Symbol
                        </span>
                        <input
                          type="text"
                          required
                          value={instSymbol}
                          onChange={(e) => setInstSymbol(e.target.value)}
                          placeholder="AUDUSD"
                          className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm uppercase"
                        />
                      </label>
                      <label className="flex flex-col gap-1 col-span-1 sm:col-span-2">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Description
                        </span>
                        <input
                          type="text"
                          value={instName}
                          onChange={(e) => setInstName(e.target.value)}
                          placeholder="AUD / USD CFD"
                          className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Class
                        </span>
                        <select
                          value={instClass}
                          onChange={(e) =>
                            setInstClass(e.target.value as InstrumentSpec['assetClass'])
                          }
                          className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                        >
                          <option value="CFD">CFD</option>
                          <option value="FX">FX</option>
                          <option value="Futures">Futures</option>
                          <option value="Equity">Equity</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Point Val
                        </span>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={instPointVal}
                          onChange={(e) => setInstPointVal(Number(e.target.value) || 1)}
                          className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Unit
                        </span>
                        <select
                          value={instUnit}
                          onChange={(e) =>
                            setInstUnit(e.target.value as InstrumentSpec['unitLabel'])
                          }
                          className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                        >
                          <option value="contracts">contracts</option>
                          <option value="lots">lots</option>
                          <option value="shares">shares</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Def. Entry
                        </span>
                        <input
                          type="number"
                          step="0.0001"
                          value={instEntry}
                          onChange={(e) => setInstEntry(Number(e.target.value) || 100)}
                          className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Decimals
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={5}
                          value={instDecimals}
                          onChange={(e) => setInstDecimals(Number(e.target.value) || 0)}
                          className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                        />
                      </label>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label className="inline-flex items-center gap-2 font-mono text-mono-sm text-light-on-surface-variant">
                        Def. Stop Dist:
                        <input
                          type="number"
                          step="0.0001"
                          value={instStopDist}
                          onChange={(e) => setInstStopDist(Number(e.target.value) || 1)}
                          className="w-24 px-2 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                        />
                      </label>
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-xs bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        Add Symbol
                      </button>
                    </div>
                  </form>
                </>
              ) : modalTab === 'cashflow' ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <div className="p-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                      <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                        Deposits
                      </span>
                      <span className="font-mono text-mono-sm text-success tabular-nums">
                        +{formatCurrency(cashFlowSummary.totalDeposits, 0, activeCurrency)}
                      </span>
                    </div>
                    <div className="p-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                      <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                        Bonus
                      </span>
                      <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                        +{formatCurrency(cashFlowSummary.totalBonus, 0, activeCurrency)}
                      </span>
                    </div>
                    <div className="p-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                      <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                        Withdrawals
                      </span>
                      <span className="font-mono text-mono-sm text-light-error tabular-nums">
                        -{formatCurrency(cashFlowSummary.totalWithdrawals, 0, activeCurrency)}
                      </span>
                    </div>
                    <div className="p-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                      <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                        Payouts
                      </span>
                      <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                        -{formatCurrency(cashFlowSummary.totalPayouts, 0, activeCurrency)}
                      </span>
                    </div>
                    <div className="p-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm col-span-2 sm:col-span-1">
                      <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                        Net Flow
                      </span>
                      <span
                        className={`font-mono text-mono-sm tabular-nums ${
                          cashFlowSummary.netCashFlow >= 0 ? 'text-success' : 'text-light-error'
                        }`}
                      >
                        {formatSignedCurrency(cashFlowSummary.netCashFlow, 0, activeCurrency)}
                      </span>
                    </div>
                  </div>

                  <p className="font-body text-xs text-light-on-surface-variant">
                    Deposits, bonuses, withdrawals, and prop-firm payouts adjust Account Cash Balance
                    only. Trading expectancy, profit factor, and drawdown checks remain isolated to
                    closed trade results.
                    {activeAccountId === ALL_ACCOUNTS_KEY && (
                      <span className="block mt-1 text-light-primary font-medium">
                        Combined view active — showing all accounts; new cash flows &amp; goals save
                        to {accounts.find((a) => a.id === effectiveWriteAccountId)?.name ?? 'primary account'}.
                      </span>
                    )}
                  </p>

                  <div className="flex flex-col gap-1.5">
                    {cashFlows.length === 0 ? (
                      <p className="p-3 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-xs text-light-on-surface-variant">
                        No cash flow entries recorded for this account yet.
                      </p>
                    ) : (
                      cashFlows.map((cf) => {
                        const isInflow = cf.type === 'Deposit' || cf.type === 'Bonus';
                        return (
                          <div
                            key={cf.id}
                            className="p-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm flex items-center justify-between gap-2"
                          >
                            <div className="flex flex-col min-w-0">
                              <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                                <span
                                  className={
                                    cf.type === 'Deposit'
                                      ? 'text-success font-semibold'
                                      : cf.type === 'Bonus' || cf.type === 'Payout'
                                        ? 'text-light-primary font-semibold'
                                        : 'text-light-error font-semibold'
                                  }
                                >
                                  {cf.type}
                                </span>{' '}
                                · {formatShortDate(cf.date)}
                              </span>
                              {cf.note && (
                                <span className="font-body text-xs text-light-on-surface-variant truncate">
                                  {cf.note}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`font-mono text-mono-sm tabular-nums ${
                                  isInflow ? 'text-success' : 'text-light-error'
                                }`}
                              >
                                {isInflow ? '+' : '-'}
                                {formatCurrency(cf.amount, 2, activeCurrency)}
                              </span>
                              <button
                                type="button"
                                onClick={() => onDeleteCashFlow(cf)}
                                aria-label={`Delete ${cf.type} entry`}
                                className="p-1 text-light-on-surface-variant hover:text-light-error rounded-sm"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form
                    onSubmit={handleAddCashFlowSubmit}
                    className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm"
                  >
                    <span className="font-label text-label-sm uppercase text-light-primary">
                      Record Cash Flow Entry
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Date
                        </span>
                        <input
                          type="date"
                          required
                          value={cfDate}
                          onChange={(e) => setCfDate(e.target.value)}
                          className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Type
                        </span>
                        <select
                          value={cfType}
                          onChange={(e) => setCfType(e.target.value as CashFlowType)}
                          className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm"
                        >
                          <option value="Deposit">Deposit</option>
                          <option value="Bonus">Bonus</option>
                          <option value="Withdrawal">Withdrawal</option>
                          <option value="Payout">Prop Payout</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Amount ({activeCurrency})
                        </span>
                        <input
                          type="number"
                          required
                          min="0.01"
                          step="0.01"
                          value={cfAmount}
                          onChange={(e) => setCfAmount(e.target.value)}
                          placeholder="2500.00"
                          className="px-2 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                        />
                      </label>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                      <label className="flex-1 flex flex-col gap-1">
                        <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                          Note (Optional)
                        </span>
                        <input
                          type="text"
                          value={cfNote}
                          onChange={(e) => setCfNote(e.target.value)}
                          placeholder="Monthly profit split payout"
                          className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                        />
                      </label>
                      <button
                        type="submit"
                        className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-1.5 bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg whitespace-nowrap shrink-0"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                        Add Entry
                      </button>
                    </div>
                  </form>

                  {/* Per-Account Trading Goals */}
                  {goalDraft && onSaveGoals && (
                    <form
                      onSubmit={handleSaveGoalsSubmit}
                      className="pt-gutter-md border-t border-light-outline-variant flex flex-col gap-gutter-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-label text-label-sm uppercase text-light-primary">
                          <Target className="w-3.5 h-3.5" aria-hidden="true" />
                          Account Trading Goals
                        </span>
                        <span className="font-mono text-[11px] text-light-on-surface-variant">
                          {accounts.find((a) => a.id === effectiveWriteAccountId)?.name ?? 'Primary'}
                        </span>
                      </div>

                      {goalsProgress && (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div className="p-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                            <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                              Week R
                            </span>
                            <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                              {goalsProgress.weekR >= 0 ? '+' : ''}
                              {goalsProgress.weekR.toFixed(1)} / {goalDraft.weeklyRTarget}R
                            </span>
                          </div>
                          <div className="p-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                            <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                              Month R
                            </span>
                            <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                              {goalsProgress.monthR >= 0 ? '+' : ''}
                              {goalsProgress.monthR.toFixed(1)} / {goalDraft.monthlyRTarget}R
                            </span>
                          </div>
                          <div className="p-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                            <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                              Trades / Wk
                            </span>
                            <span
                              className={`font-mono text-mono-sm tabular-nums ${
                                goalsProgress.weekTrades > goalDraft.maxTradesPerWeek
                                  ? 'text-light-error'
                                  : 'text-light-on-surface'
                              }`}
                            >
                              {goalsProgress.weekTrades} / {goalDraft.maxTradesPerWeek}
                            </span>
                          </div>
                          <div className="p-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                            <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                              Win Rate
                            </span>
                            <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                              {goalsProgress.winRatePct.toFixed(0)}% / {goalDraft.targetWinRatePct}%
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                            Weekly R
                          </span>
                          <input
                            type="number"
                            step="0.5"
                            value={goalDraft.weeklyRTarget}
                            onChange={(e) =>
                              setGoalDraft({
                                ...goalDraft,
                                weeklyRTarget: Number(e.target.value) || 0,
                              })
                            }
                            className="px-2 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                            Monthly R
                          </span>
                          <input
                            type="number"
                            step="0.5"
                            value={goalDraft.monthlyRTarget}
                            onChange={(e) =>
                              setGoalDraft({
                                ...goalDraft,
                                monthlyRTarget: Number(e.target.value) || 0,
                              })
                            }
                            className="px-2 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                            Max/Wk
                          </span>
                          <input
                            type="number"
                            min={1}
                            value={goalDraft.maxTradesPerWeek}
                            onChange={(e) =>
                              setGoalDraft({
                                ...goalDraft,
                                maxTradesPerWeek: Math.max(1, Math.round(Number(e.target.value) || 1)),
                              })
                            }
                            className="px-2 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                            Win %
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={goalDraft.targetWinRatePct}
                            onChange={(e) =>
                              setGoalDraft({
                                ...goalDraft,
                                targetWinRatePct: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                              })
                            }
                            className="px-2 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                          />
                        </label>
                        <label className="flex flex-col gap-1 col-span-2 sm:col-span-1">
                          <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                            Rule %
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={goalDraft.complianceTargetPct}
                            onChange={(e) =>
                              setGoalDraft({
                                ...goalDraft,
                                complianceTargetPct: Math.min(
                                  100,
                                  Math.max(0, Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className="px-2 py-1 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-mono text-mono-sm tabular-nums"
                          />
                        </label>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                        <label className="flex-1 flex flex-col gap-1">
                          <span className="font-label text-[10px] uppercase text-light-on-surface-variant">
                            Focus Note
                          </span>
                          <input
                            type="text"
                            value={goalDraft.focusNote}
                            onChange={(e) =>
                              setGoalDraft({ ...goalDraft, focusNote: e.target.value })
                            }
                            placeholder="Process focus for this account..."
                            className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                          />
                        </label>
                        <button
                          type="submit"
                          className="inline-flex items-center justify-center gap-1.5 px-gutter-md py-1.5 bg-light-surface-container-lowest border border-light-primary text-light-primary rounded-sm font-label text-label-sm uppercase hover:bg-light-primary hover:text-light-on-primary transition-colors whitespace-nowrap shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Save Goals
                        </button>
                      </div>
                    </form>
                  )}
                </>
              ) : (
                <div className="flex flex-col gap-gutter-md">
                  {!isSupabaseConfigured ? (
                    <div className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-2">
                      <span className="font-label text-label-sm uppercase text-light-primary">
                        Supabase Setup Required
                      </span>
                      <p className="font-body text-body-md text-light-on-surface">
                        This app is ready for Vercel and Supabase cloud sync. Run{' '}
                        <code className="font-mono text-mono-sm px-1 py-0.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm">
                          supabase/schema.sql
                        </code>{' '}
                        in your Supabase SQL Editor, then add{' '}
                        <code className="font-mono text-mono-sm px-1 py-0.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm">
                          VITE_SUPABASE_URL
                        </code>{' '}
                        and{' '}
                        <code className="font-mono text-mono-sm px-1 py-0.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm">
                          VITE_SUPABASE_ANON_KEY
                        </code>{' '}
                        to your Vercel project environment variables.
                      </p>
                      <p className="font-body text-xs text-light-on-surface-variant">
                        Until those environment variables are configured, all accounts, trades,
                        diary entries, and chart screenshots stay stored locally on this device.
                      </p>
                    </div>
                  ) : cloudUser ? (
                    <div className="flex flex-col gap-gutter-md">
                      <div className="p-gutter-md bg-light-secondary-container/30 border border-light-primary/40 rounded-sm flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex flex-col gap-0.5">
                          <span className="font-label text-label-sm uppercase text-light-primary">
                            Signed In
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface">
                            {cloudUser.email}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={authBusy || cloudSyncBusy}
                          onClick={handleCloudSignOut}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-sm hover:border-light-error hover:text-light-error disabled:opacity-50"
                        >
                          <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                          Sign Out
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
                        <button
                          type="button"
                          disabled={cloudSyncBusy}
                          onClick={() => void onCloudPull()}
                          className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm hover:border-light-primary text-left flex flex-col gap-1 disabled:opacity-50"
                        >
                          <span className="inline-flex items-center gap-1.5 font-label text-label-lg text-light-on-surface">
                            <Download className="w-4 h-4 text-light-primary" aria-hidden="true" />
                            Pull from Cloud
                          </span>
                          <span className="font-body text-xs text-light-on-surface-variant">
                            Load your latest accounts, trades, diary entries, and instruments from
                            Supabase.
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={cloudSyncBusy}
                          onClick={() => void onCloudPush()}
                          className="p-gutter-md bg-light-surface-container-low border border-light-outline-variant rounded-sm hover:border-light-primary text-left flex flex-col gap-1 disabled:opacity-50"
                        >
                          <span className="inline-flex items-center gap-1.5 font-label text-label-lg text-light-on-surface">
                            <Upload className="w-4 h-4 text-light-primary" aria-hidden="true" />
                            Push Local to Cloud
                          </span>
                          <span className="font-body text-xs text-light-on-surface-variant">
                            Upload local records, prune deleted items, and sync chart screenshots to
                            Supabase Storage.
                          </span>
                        </button>
                      </div>

                      {/* Live Sync Status Strip */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="p-2.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                          <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                            Sync Status
                          </span>
                          <span
                            className={`font-mono text-mono-sm uppercase font-semibold ${
                              syncStatus === 'synced'
                                ? 'text-success'
                                : syncStatus === 'error'
                                  ? 'text-light-error'
                                  : syncStatus === 'syncing'
                                    ? 'text-light-primary'
                                    : 'text-light-on-surface'
                            }`}
                          >
                            {syncStatus}
                          </span>
                        </div>
                        <div className="p-2.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                          <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                            Last Synced
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                            {lastSyncedAt
                              ? new Date(lastSyncedAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  second: '2-digit',
                                })
                              : 'Not yet'}
                          </span>
                        </div>
                        <div className="p-2.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                          <span className="block font-label text-[10px] uppercase text-light-on-surface-variant">
                            Snapshot Size
                          </span>
                          <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                            {lastPayloadBytes !== null
                              ? `${(lastPayloadBytes / 1024).toFixed(1)} KB`
                              : '—'}
                          </span>
                        </div>
                      </div>

                      {onToggleAutoSync && (
                        <div className="flex items-center justify-between px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm">
                          <div className="flex flex-col">
                            <span className="font-label text-label-sm uppercase text-light-on-surface">
                              Background Sync &amp; Realtime
                            </span>
                            <span className="font-body text-xs text-light-on-surface-variant">
                              Push edits after 1.8s; reconcile on reconnect, tab resume, and every minute while open.
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleAutoSync(!autoSyncEnabled)}
                            aria-pressed={autoSyncEnabled}
                            className={`px-3 py-1 rounded-sm border font-mono text-mono-sm uppercase shrink-0 ${
                              autoSyncEnabled
                                ? 'bg-light-primary text-light-on-primary border-light-primary'
                                : 'bg-light-surface-container-lowest text-light-on-surface-variant border-light-outline-variant'
                            }`}
                          >
                            {autoSyncEnabled ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      )}

                      {syncError && (
                        <div className="px-3 py-2 bg-light-error-container/30 border border-light-error/40 rounded-sm font-body text-xs text-light-error">
                          {syncError}
                        </div>
                      )}
                      {syncMessage && !syncError && (
                        <div className="px-3 py-2 bg-light-secondary-container/30 border border-light-primary/30 rounded-sm font-body text-xs text-light-on-surface">
                          {syncMessage}
                        </div>
                      )}

                      <p className="font-body text-xs text-light-on-surface-variant">
                        Every trade, account, instrument, diary entry, review, goal, and chart
                        screenshot syncs while signed in using last-write-wins timestamps. Offline
                        changes queue locally until the app reconnects.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-gutter-md">
                      <div className="flex gap-2 border-b border-light-outline-variant pb-2">
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('signin');
                            setAuthError(null);
                          }}
                          className={`px-3 py-1 rounded-sm font-label text-label-sm uppercase ${
                            authMode === 'signin'
                              ? 'bg-light-primary text-light-on-primary'
                              : 'bg-light-surface-container-low text-light-on-surface-variant'
                          }`}
                        >
                          Sign In
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAuthMode('signup');
                            setAuthError(null);
                          }}
                          className={`px-3 py-1 rounded-sm font-label text-label-sm uppercase ${
                            authMode === 'signup'
                              ? 'bg-light-primary text-light-on-primary'
                              : 'bg-light-surface-container-low text-light-on-surface-variant'
                          }`}
                        >
                          Create Account
                        </button>
                      </div>

                      <form onSubmit={handleCloudEmailSubmit} className="flex flex-col gap-gutter-sm">
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                            Email
                          </span>
                          <input
                            type="email"
                            required
                            autoComplete="email"
                            value={authEmail}
                            onChange={(e) => setAuthEmail(e.target.value)}
                            placeholder="trader@example.com"
                            className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                          />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                            Password
                          </span>
                          <input
                            type="password"
                            required
                            minLength={6}
                            autoComplete={authMode === 'signin' ? 'current-password' : 'new-password'}
                            value={authPassword}
                            onChange={(e) => setAuthPassword(e.target.value)}
                            placeholder="Minimum 6 characters"
                            className="px-2.5 py-1.5 bg-light-surface-container-low border border-light-outline-variant rounded-sm font-body text-body-md"
                          />
                        </label>
                        {authError && (
                          <p className="font-body text-xs text-light-error">{authError}</p>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            disabled={authBusy}
                            onClick={() => void handleCloudGoogle()}
                            className="px-3 py-1.5 bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-sm hover:border-light-primary disabled:opacity-50"
                          >
                            Continue with Google
                          </button>
                          <button
                            type="submit"
                            disabled={authBusy}
                            className="px-gutter-md py-1.5 bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg disabled:opacity-50"
                          >
                            {authMode === 'signin' ? 'Sign In' : 'Create Account'}
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
