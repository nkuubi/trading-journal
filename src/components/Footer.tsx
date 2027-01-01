interface FooterProps {
  lastUpdated: string;
  onOpenRulebook?: () => void;
  onOpenPalette?: () => void;
}

export function Footer({ lastUpdated, onOpenRulebook, onOpenPalette }: FooterProps) {
  return (
    <footer className="border-t border-light-outline-variant bg-light-surface-container-lowest mt-auto">
      <div className="max-w-[1440px] mx-auto px-gutter-md md:px-page-margin py-gutter-md flex flex-col sm:flex-row items-center justify-between gap-gutter-sm">
        <span className="font-mono text-mono-sm text-light-on-surface-variant">
          MERIDIAN LEDGER · EMPIRICAL TRADING LABORATORY
        </span>
        <div className="flex flex-wrap items-center justify-center gap-4">
          {onOpenRulebook && (
            <button
              type="button"
              onClick={onOpenRulebook}
              className="font-mono text-mono-sm text-light-primary hover:underline"
            >
              Rulebook
            </button>
          )}
          {onOpenPalette && (
            <button
              type="button"
              onClick={onOpenPalette}
              className="font-mono text-mono-sm text-light-on-surface-variant hover:text-light-primary"
            >
              Quick Jump (⌘K)
            </button>
          )}
          <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            LAST CALIBRATED {lastUpdated}
          </span>
        </div>
      </div>
    </footer>
  );
}
