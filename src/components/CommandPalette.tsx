import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  BookMarked,
  CheckSquare,
  Cloud,
  CornerDownLeft,
  Eye,
  Layers,
  List,
  Plus,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import { ActiveView, ALL_ACCOUNTS_KEY, PropAccount, TradeRecord } from '../types';
import { formatSignedR } from '../utils/analytics';

export type WorkspaceModalTab = 'accounts' | 'instruments' | 'cashflow' | 'cloud';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  accounts: PropAccount[];
  activeAccountId: string;
  trades: TradeRecord[];
  onNavigate: (view: ActiveView) => void;
  onSelectAccount: (accountId: string) => void;
  onOpenTrade: (tradeId: string) => void;
  onOpenWorkspaceTab: (tab: WorkspaceModalTab) => void;
}

interface PaletteItem {
  id: string;
  group: 'Views' | 'Actions' | 'Accounts' | 'Trades';
  title: string;
  subtitle: string;
  keywords: string;
  icon: typeof Activity;
  badge?: string;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
  accounts,
  activeAccountId,
  trades,
  onNavigate,
  onSelectAccount,
  onOpenTrade,
  onOpenWorkspaceTab,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const viewItems: PaletteItem[] = [
      {
        id: 'view-performance',
        group: 'Views',
        title: 'Performance & Edge',
        subtitle: 'Equity curve, expectancy, MAE/MFE, prop guardrails',
        keywords: 'dashboard stats equity analytics edge',
        icon: Activity,
        onSelect: () => onNavigate('performance'),
      },
      {
        id: 'view-edge-lab',
        group: 'Views',
        title: 'Edge Lab',
        subtitle: 'Tiltmeter, Edge Finder, Exit Optimizer, Missed Trades & Chart Lab',
        keywords: 'edgewonk tiltmeter tilt edge finder optimizer what-if missed trades chart lab screenshots gallery',
        icon: Activity,
        onSelect: () => onNavigate('edge-lab'),
      },
      {
        id: 'view-trade-log',
        group: 'Views',
        title: 'Trade Log',
        subtitle: 'Filter, inspect, duplicate, and edit trades',
        keywords: 'journal ledger history executions',
        icon: List,
        onSelect: () => onNavigate('trade-log'),
      },
      {
        id: 'view-checklist',
        group: 'Views',
        title: 'Setup Checklist',
        subtitle: 'Log new trade with Apgar, Divergence & FX sizer',
        keywords: 'log new trade entry sizer apgar ross elder',
        icon: CheckSquare,
        onSelect: () => onNavigate('setup-checklist'),
      },
      {
        id: 'view-watchlist',
        group: 'Views',
        title: 'Triple Screen Watchlist',
        subtitle: 'Armed pairs, Impulse checks & candle countdowns',
        keywords: 'radar armed setups monitor',
        icon: Eye,
        onSelect: () => onNavigate('watchlist'),
      },
      {
        id: 'view-diary',
        group: 'Views',
        title: 'Elder Diary, Reviews & Life Index',
        subtitle: 'Daily notes, wrap-ups, weekly scorecards & 40-pt gate',
        keywords: 'diary journal review weekly life index psychology',
        icon: BookOpen,
        onSelect: () => onNavigate('elder-diary'),
      },
      {
        id: 'view-simulator',
        group: 'Views',
        title: 'Risk & Drawdown Simulator',
        subtitle: 'Monte Carlo stress test of 2%/6% limits',
        keywords: 'monte carlo simulation drawdown risk',
        icon: Activity,
        onSelect: () => onNavigate('risk-simulator'),
      },
      {
        id: 'view-rulebook',
        group: 'Views',
        title: 'Trading Rulebook',
        subtitle: 'Triple Screen, Ross Law of Charts, Apgar & risk limits',
        keywords: 'rules guide reference manual law of charts apgar',
        icon: BookMarked,
        onSelect: () => onNavigate('rulebook'),
      },
    ];

    const actionItems: PaletteItem[] = [
      {
        id: 'act-new-trade',
        group: 'Actions',
        title: 'Log New Trade',
        subtitle: 'Open Setup Checklist and position sizer',
        keywords: 'create add execute position',
        icon: Plus,
        onSelect: () => onNavigate('setup-checklist'),
      },
      {
        id: 'act-cashflow',
        group: 'Actions',
        title: 'Cash Flow & Trading Goals',
        subtitle: 'Deposits, bonuses, withdrawals, payouts & weekly goals',
        keywords: 'deposit bonus withdrawal payout capital goals config workspace',
        icon: Wallet,
        onSelect: () => onOpenWorkspaceTab('cashflow'),
      },
      {
        id: 'act-accounts',
        group: 'Actions',
        title: 'Manage Accounts & Risk Rules',
        subtitle: 'Equity, prop-firm limits, drawdown mode & currency',
        keywords: 'workspace configuration settings accounts broker',
        icon: Layers,
        onSelect: () => onOpenWorkspaceTab('accounts'),
      },
      {
        id: 'act-cloud',
        group: 'Actions',
        title: 'Cloud Sync & Auto-Sync',
        subtitle: 'Supabase sync status, background sync & manual push/pull',
        keywords: 'supabase sync backup cloud realtime',
        icon: Cloud,
        onSelect: () => onOpenWorkspaceTab('cloud'),
      },
    ];

    const accountItems: PaletteItem[] = [
      {
        id: `acc-${ALL_ACCOUNTS_KEY}`,
        group: 'Accounts',
        title: 'All Accounts (Combined)',
        subtitle: 'View trades, reviews, diary & cash flows across all accounts',
        keywords: 'all combined portfolio aggregate',
        icon: Layers,
        badge: activeAccountId === ALL_ACCOUNTS_KEY ? 'ACTIVE' : undefined,
        onSelect: () => onSelectAccount(ALL_ACCOUNTS_KEY),
      },
      ...accounts.map((acc) => ({
        id: `acc-${acc.id}`,
        group: 'Accounts' as const,
        title: acc.name,
        subtitle: `${acc.brokerName} · ${acc.phase} · ${acc.currency} ${acc.accountEquity.toLocaleString()}`,
        keywords: `${acc.brokerName} ${acc.phase} ${acc.currency} account`,
        icon: Layers,
        badge: activeAccountId === acc.id ? 'ACTIVE' : undefined,
        onSelect: () => onSelectAccount(acc.id),
      })),
    ];

    const recentTrades = trades
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || b.tradeNumber - a.tradeNumber);

    const tradeItems: PaletteItem[] = recentTrades.map((t) => ({
      id: `trade-${t.id}`,
      group: 'Trades',
      title: `${t.id} · ${t.instrument} ${t.direction}`,
      subtitle: `${t.date} · ${t.setupId} · Grade ${t.grade} · ${t.status}`,
      keywords: `${t.id} ${t.instrument} ${t.rawSymbol ?? ''} ${t.direction} ${t.setupId} ${t.date} ${t.notes}`,
      icon: List,
      badge: t.status === 'OPEN' ? 'OPEN' : formatSignedR(t.rMultiple),
      onSelect: () => onOpenTrade(t.id),
    }));

    return [...viewItems, ...actionItems, ...accountItems, ...tradeItems];
  }, [accounts, activeAccountId, trades, onNavigate, onSelectAccount, onOpenTrade, onOpenWorkspaceTab]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      const nonTrades = allItems.filter((item) => item.group !== 'Trades');
      const topTrades = allItems.filter((item) => item.group === 'Trades').slice(0, 6);
      return [...nonTrades, ...topTrades];
    }
    const tokens = q.split(/\s+/);
    return allItems
      .filter((item) => {
        const hay = `${item.title} ${item.subtitle} ${item.keywords} ${item.group}`.toLowerCase();
        return tokens.every((tok) => hay.includes(tok));
      })
      .slice(0, 24);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[activeIndex]) {
        e.preventDefault();
        filtered[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  let lastGroup: string | null = null;

  return (
    <div
      className="fixed inset-0 z-50 bg-light-on-surface/40 backdrop-blur-[1px] flex items-start justify-center pt-[10vh] px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      <div
        className="w-full max-w-xl bg-light-surface-container-lowest border border-light-outline-variant rounded-sm shadow-xl overflow-hidden flex flex-col max-h-[75vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-light-outline-variant">
          <Search className="w-4 h-4 text-light-on-surface-variant shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to view, account, trade ID, or action..."
            className="w-full bg-transparent outline-none font-body text-body-md text-light-on-surface placeholder:text-light-on-surface-variant"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="p-1 text-light-on-surface-variant hover:text-light-on-surface"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 py-2">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center font-body text-body-md text-light-on-surface-variant">
              No matching views, accounts, or trades.
            </div>
          ) : (
            filtered.map((item, idx) => {
              const showGroup = item.group !== lastGroup;
              lastGroup = item.group;
              const Icon = item.icon;
              const isSelected = idx === activeIndex;
              return (
                <div key={item.id}>
                  {showGroup && (
                    <div className="px-4 pt-2.5 pb-1 font-label text-label-sm uppercase text-light-on-surface-variant">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      item.onSelect();
                      onClose();
                    }}
                    className={`w-full px-4 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-light-primary/10 text-light-on-surface'
                        : 'hover:bg-light-surface-container-low text-light-on-surface'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isSelected ? 'text-light-primary' : 'text-light-on-surface-variant'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="font-body text-body-md font-medium truncate">
                          {item.title}
                        </div>
                        <div className="font-body text-[12px] text-light-on-surface-variant truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.badge && (
                        <span className="font-mono text-[11px] px-1.5 py-0.5 border border-light-outline-variant bg-light-surface-container-low rounded-sm text-light-on-surface-variant tabular-nums">
                          {item.badge}
                        </span>
                      )}
                      {isSelected && (
                        <CornerDownLeft
                          className="w-3.5 h-3.5 text-light-primary"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-light-outline-variant bg-light-surface-container-low flex items-center justify-between font-mono text-[11px] text-light-on-surface-variant">
          <span>↑↓ Navigate · ↵ Open · Esc Close</span>
          <span>⌘K / Ctrl+K</span>
        </div>
      </div>
    </div>
  );
}
