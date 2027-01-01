import {
  ArrowLeft,
  BookOpen,
  CheckSquare,
  Compass,
  Eye,
  HeartPulse,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { ActiveView } from '../types';
import { ELDER_STRATEGIES, ELDER_STRATEGY_HINTS, TIMEFRAME_STACKS } from '../utils/tradingRules';

interface RulebookViewProps {
  onNavigate: (view: ActiveView) => void;
}

const APGAR_ROWS = [
  { metric: 'Higher Timeframe Impulse', p0: 'Against direction', p1: 'Same color as trade', p2: 'Blue after opposite color' },
  { metric: 'Intermediate Impulse', p0: 'Against direction', p1: 'Same color as trade', p2: 'Blue after opposite color' },
  { metric: 'Price vs Value (13–26 EMA)', p0: 'Extended past value', p1: 'Inside value zone', p2: 'Cheap side of value' },
  { metric: 'False Breakout Status', p0: 'None', p1: 'In place', p2: 'Near / closing back inside' },
  { metric: 'Divergence Perfection', p0: 'Neither timeframe', p1: 'One timeframe', p2: 'Both timeframes' },
];

const CONGESTION_ROWS = [
  { bars: '< 3 bars', label: 'Too short to count', rule: 'Do not classify as a ledge or range.' },
  { bars: '3–10 bars', label: 'Ledge', rule: 'Trade the breakout using height projection (high + height / low − height).' },
  { bars: '11–20 bars', label: "No-man's land", rule: 'Wait for clearer structure or step up one timeframe.' },
  { bars: '21+ bars', label: 'Trading range', rule: 'Apply 0.146 / 0.236 range envelope breakout bands and inner boundaries.' },
];

const LIFE_INDEX_GATES = [
  { score: '32–40', label: 'OPTIMAL', action: 'Full standard risk allowed.', tone: 'text-light-success bg-light-success-container/35 border-light-success/30' },
  { score: '24–31', label: 'GOOD', action: 'Standard position sizing.', tone: 'text-light-primary bg-light-primary/10 border-light-primary/25' },
  { score: '16–23', label: 'MARGINAL', action: 'Cut size by 50% and take A-grade setups only.', tone: 'text-amber-800 bg-amber-50 border-amber-200' },
  { score: '0–15', label: 'POOR', action: 'Stand aside. No new risk permitted.', tone: 'text-light-error bg-light-error-container/40 border-light-error/30' },
];

export function RulebookView({ onNavigate }: RulebookViewProps) {
  return (
    <div className="flex flex-col gap-gutter-lg">
      {/* Header */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md pb-gutter-lg border-b border-light-outline-variant">
        <div className="flex flex-col gap-gutter-xs max-w-2xl">
          <button
            type="button"
            onClick={() => onNavigate('setup-checklist')}
            className="inline-flex items-center gap-1.5 font-label text-label-lg text-light-primary hover:underline w-fit mb-1"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            Back to Setup Checklist
          </button>
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-light-primary" aria-hidden="true" />
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-light-on-surface text-balance">
              Trading Rulebook
            </h1>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Canonical reference for Alexander Elder&apos;s Triple Screen &amp; Impulse censorship, Joe
            Ross&apos;s Law of Charts &amp; congestion envelopes, Hybrid Honesty Check, risk limits,
            and readiness gates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <button
            type="button"
            onClick={() => onNavigate('watchlist')}
            className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-lg hover:bg-light-surface-container-low"
          >
            <Eye className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
            Watchlist
          </button>
          <button
            type="button"
            onClick={() => onNavigate('setup-checklist')}
            className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm bg-light-surface-container-lowest border border-light-outline-variant rounded-sm font-label text-label-lg hover:bg-light-surface-container-low"
          >
            <CheckSquare className="w-4 h-4 text-light-on-surface-variant" aria-hidden="true" />
            Setup Checklist
          </button>
          <button
            type="button"
            onClick={() => onNavigate('risk-simulator')}
            className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary border border-light-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container"
          >
            <TrendingUp className="w-4 h-4" aria-hidden="true" />
            Risk Simulator
          </button>
        </div>
      </section>

      {/* Section 1: Triple Screen & Impulse Censorship */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center gap-2 border-b border-light-outline-variant pb-gutter-sm">
            <Compass className="w-4 h-4 text-light-primary" aria-hidden="true" />
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Triple Screen &amp; Timeframe Stacks
            </h2>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Every trade begins on a three-frame stack. Screen 1 sets the tide, Screen 2 finds the
            wave against the tide, and Screen 3 times the entry order.
          </p>
          <div className="flex flex-col gap-2">
            {TIMEFRAME_STACKS.map((stack) => (
              <div
                key={stack}
                className="flex items-center justify-between px-3 py-2 bg-light-surface-container-low border border-light-outline-variant rounded-sm"
              >
                <span className="font-mono text-mono-sm text-light-on-surface font-medium">
                  {stack}
                </span>
                <span className="font-label text-label-sm uppercase text-light-on-surface-variant">
                  Tide / Wave / Trigger
                </span>
              </div>
            ))}
          </div>
          <div className="bg-light-error-container/25 border border-light-error/30 rounded-sm p-3">
            <div className="font-label text-label-sm uppercase text-light-error mb-1">
              Dual-Chart Impulse Censorship Rule
            </div>
            <p className="font-body text-body-md text-light-on-surface">
              Never go <strong>LONG</strong> if either the higher or intermediate Impulse bar is{' '}
              <strong>Red</strong>. Never go <strong>SHORT</strong> if either is{' '}
              <strong>Green</strong>. Blue bars remove the prohibition.
            </p>
          </div>
        </article>

        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center gap-2 border-b border-light-outline-variant pb-gutter-sm">
            <ShieldAlert className="w-4 h-4 text-light-primary" aria-hidden="true" />
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Risk Guardrails (2% / 6% &amp; Prop Rules)
            </h2>
          </div>
          <ul className="flex flex-col gap-2.5 font-body text-body-md text-light-on-surface">
            <li className="border-l-2 border-light-primary pl-3">
              <strong>2% Per-Trade Cap (Shark Rule):</strong> Hard ceiling on combined entry risk,
              slippage, and spread for any single trade.
            </li>
            <li className="border-l-2 border-light-primary pl-3">
              <strong>6% Monthly Cap (Piranha Rule):</strong> Stop opening new risk for the rest of
              the month once realized losses plus open stop-out risk reach 6% of equity.
            </li>
            <li className="border-l-2 border-light-outline-variant pl-3">
              <strong>Prop-Firm Limits:</strong> Daily loss limit, static or trailing max drawdown,
              minimum trading days, and consistency cap are monitored per account in Performance &amp; Edge.
            </li>
            <li className="border-l-2 border-light-outline-variant pl-3">
              <strong>2:1 Minimum Reward-to-Risk:</strong> Watchlist plans below 2:1 trigger a
              warning before execution.
            </li>
          </ul>
        </article>
      </section>

      {/* Section 2: Alexander Elder Setups & Apgar */}
      <section className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-light-outline-variant pb-gutter-sm">
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Alexander Elder Setups &amp; Trade Apgar (0–10)
          </h2>
          <span className="font-mono text-mono-sm text-light-on-surface-variant">
            PASS: ≥ 7 / 10 WITH ZERO ZEROS
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md">
          {ELDER_STRATEGIES.map((strategy) => (
            <div
              key={strategy}
              className="p-3 bg-light-surface-container-low border border-light-outline-variant rounded-sm flex flex-col gap-1"
            >
              <div className="font-label text-label-sm uppercase text-light-primary">{strategy}</div>
              <p className="font-body text-body-md text-light-on-surface-variant">
                {ELDER_STRATEGY_HINTS[strategy]}
              </p>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-light-outline-variant font-label text-label-sm uppercase text-light-on-surface-variant">
                <th className="py-2 pr-4">Apgar Row</th>
                <th className="py-2 pr-4">0 pts (Reject)</th>
                <th className="py-2 pr-4">1 pt</th>
                <th className="py-2">2 pts</th>
              </tr>
            </thead>
            <tbody className="font-body text-body-md divide-y divide-light-outline-variant">
              {APGAR_ROWS.map((r) => (
                <tr key={r.metric}>
                  <td className="py-2 pr-4 font-medium text-light-on-surface">{r.metric}</td>
                  <td className="py-2 pr-4 text-light-error">{r.p0}</td>
                  <td className="py-2 pr-4 text-light-on-surface-variant">{r.p1}</td>
                  <td className="py-2 text-light-success">{r.p2}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-light-surface-container-low border border-light-outline-variant rounded-sm p-3">
          <div className="font-label text-label-sm uppercase text-light-on-surface mb-1">
            Mandatory Divergence Checklist (MACD-H / Force Index)
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant">
            1) Second price extreme exceeds the first · 2) Second histogram extreme is shallower on
            the same side of zero · 3) Histogram crossed zero between extremes · 4) For false
            breakouts, a bar must close back inside the broken level. Ideal quality: 20–40 bars
            apart and second peak ≤ 50% as deep as the first.
          </p>
        </div>
      </section>

      {/* Section 3: Joe Ross Law of Charts & Envelopes */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-lg">
        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-sm text-light-on-surface border-b border-light-outline-variant pb-gutter-sm">
            Joe Ross · Law of Charts &amp; Congestion
          </h2>
          <ul className="flex flex-col gap-2 font-body text-body-md text-light-on-surface-variant">
            <li>
              <strong className="text-light-on-surface">1-2-3 High / Low:</strong> Structural trend
              reversal marking the failure to make a new extreme followed by a Point 2 break.
            </li>
            <li>
              <strong className="text-light-on-surface">Ross Hook (Rh):</strong> First correction
              after a 1-2-3 breakout or trending move; continuation entry above/below the hook.
            </li>
            <li>
              <strong className="text-light-on-surface">Traders&apos; Trick Entry (TTE):</strong>{' '}
              Enter during the pullback bars before the Point 2 or Ross Hook breaks to improve
              reward-to-risk and clear overhead congestion early.
            </li>
          </ul>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant font-label text-label-sm uppercase text-light-on-surface-variant">
                  <th className="py-1.5 pr-3">Bars</th>
                  <th className="py-1.5 pr-3">Classification</th>
                  <th className="py-1.5">Execution Rule</th>
                </tr>
              </thead>
              <tbody className="font-body text-body-md divide-y divide-light-outline-variant">
                {CONGESTION_ROWS.map((row) => (
                  <tr key={row.bars}>
                    <td className="py-2 pr-3 font-mono text-mono-sm text-light-on-surface whitespace-nowrap">
                      {row.bars}
                    </td>
                    <td className="py-2 pr-3 font-medium text-light-on-surface whitespace-nowrap">
                      {row.label}
                    </td>
                    <td className="py-2 text-light-on-surface-variant">{row.rule}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>

        <article className="bg-light-surface-container-lowest border border-light-outline-variant rounded-sm p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center gap-2 border-b border-light-outline-variant pb-gutter-sm">
            <HeartPulse className="w-4 h-4 text-light-primary" aria-hidden="true" />
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Hybrid Honesty Check &amp; Life Index Gates
            </h2>
          </div>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Before committing capital on a hybrid setup, verify you are not forcing a Ross pattern
            onto an Elder veto, nor entering a reversal when price is still accelerating into the
            value zone. Check your 40-point pre-trade Life Index in the Elder Diary before the
            session opens.
          </p>
          <div className="flex flex-col gap-2">
            {LIFE_INDEX_GATES.map((gate) => (
              <div
                key={gate.label}
                className={`flex items-center justify-between px-3 py-2 rounded-sm border ${gate.tone}`}
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-mono-sm font-semibold tabular-nums">
                    {gate.score}
                  </span>
                  <span className="font-label text-label-sm uppercase font-semibold">
                    {gate.label}
                  </span>
                </div>
                <span className="font-body text-body-md text-right">{gate.action}</span>
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('elder-diary')}
            className="mt-auto inline-flex items-center justify-center gap-1.5 px-gutter-md py-gutter-sm bg-light-surface-container-low border border-light-outline-variant rounded-sm font-label text-label-lg hover:bg-light-surface-container"
          >
            Open Elder Diary &amp; Life Index
          </button>
        </article>
      </section>
    </div>
  );
}
