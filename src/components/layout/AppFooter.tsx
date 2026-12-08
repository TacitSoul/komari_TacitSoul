import { Fragment, useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUp, ArrowDown, Cpu } from 'lucide-react';
import { WebSocketStatus } from '@/components/WebSocketStatus';
import { useAppConfig } from '@/hooks/useAppConfig';
import { formatSpeed, cn } from '@/lib/utils';
import { separatorPriority, type FooterSegmentPriority } from '@/lib/footerSegments';
import './app-footer.css';

const THEME_REPO_URL = 'https://github.com/TacitSoul/komari_TacitSoul';

function FooterSep({ className }: { className?: string }) {
  // A drawn rule rather than a "|" glyph: the glyph's ink is taller than its line box
  // in CJK fonts and the clipped status bar cut its ends off.
  return (
    <span
      aria-hidden
      className={cn(
        'inline-block self-center h-[1.1em] w-px shrink-0 bg-current text-muted-foreground/40 select-none',
        className,
      )}
    />
  );
}

interface FleetMetrics {
  avgCpu: number | null;
  up: number | null;
  down: number | null;
}

function FooterFleetMetrics({ avgCpu, up, down }: FleetMetrics) {
  const { t } = useTranslation();
  const scopeId = useId();
  const cpuTone =
    avgCpu === null || avgCpu < 60 ? 'text-success' : avgCpu < 85 ? 'text-warning' : 'text-destructive';
  const cpuLabel = t('hud.avgCpu');
  const upLabel = t('fleet.upload');
  const downLabel = t('fleet.download');
  const showRates = up !== null || down !== null;

  return (
    <div className="footer-fleet-metrics flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1" role="group" aria-labelledby={scopeId}>
      <span id={scopeId} className="font-medium">{t('fleet.siteScope')}</span>
      {avgCpu !== null && (
        <div className="flex items-center gap-1" title={cpuLabel}>
          <Cpu className={cn('h-3 w-3 shrink-0', cpuTone)} aria-hidden />
          <span className="sr-only">{cpuLabel}{' '}</span>
          <span className={cn('font-metric whitespace-nowrap', cpuTone)}>{avgCpu.toFixed(0)}%</span>
        </div>
      )}
      {showRates && (
        <>
          <div className="flex items-center gap-1" title={upLabel}>
            <ArrowUp className="h-3 w-3 text-success/80 shrink-0" aria-hidden />
            <span className="sr-only">{upLabel}{' '}</span>
            <span className="font-metric text-success whitespace-nowrap">{up === null ? '—' : formatSpeed(up)}</span>
          </div>
          <div className="flex items-center gap-1" title={downLabel}>
            <ArrowDown className="h-3 w-3 text-primary/80 shrink-0" aria-hidden />
            <span className="sr-only">{downLabel}{' '}</span>
            <span className="font-metric text-primary whitespace-nowrap">{down === null ? '—' : formatSpeed(down)}</span>
          </div>
        </>
      )}
    </div>
  );
}

interface AppFooterProps {
  fleetMetrics?: FleetMetrics;
  version: string;
  customFooter?: string;
  /** Hide the whole credit line — Powered by Komari Monitor, version, theme — leaving only the custom footer text. */
  hideCredit?: boolean;
  showFooterMetaOnMobile: boolean;
}

interface FooterSegment extends FooterSegmentPriority {
  key: string;
  node: ReactNode;
}

export function AppFooter({
  fleetMetrics,
  version,
  customFooter,
  hideCredit = false,
  showFooterMetaOnMobile,
}: AppFooterProps) {
  const { t } = useTranslation();
  const appConfig = useAppConfig();
  const footerText = customFooter?.trim() ?? '';

  // Right-hand group, in display order. Credits drop first as the bar narrows (pri-2 / pri-1);
  // the site's own footer text is never dropped, it truncates instead (full text in the tooltip).
  const segments: FooterSegment[] = [];
  if (!hideCredit) {
    segments.push({
      key: 'powered',
      pri: 2,
      node: (
        <span className="footer-pri-2 leading-none shrink-0">
          {t('footer.poweredBy')}{' '}
          <a
            href="https://github.com/komari-monitor/komari"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline"
          >
            Komari Monitor
          </a>
        </span>
      ),
    });
  }
  if (!hideCredit && appConfig.isLoggedIn && version) {
    segments.push({
      key: 'version',
      pri: 2,
      node: (
        <span className="footer-pri-2 font-metric tabular-nums text-muted-foreground leading-none shrink-0">
          {version}
        </span>
      ),
    });
  }
  if (!hideCredit) {
    segments.push({
      key: 'theme',
      pri: 1,
      node: (
        <span className="footer-pri-1 leading-none shrink-0">
          {t('footer.theme')}{' '}
          <a
            href={THEME_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-foreground/80 hover:text-primary hover:underline"
          >
            Tacit Soul
          </a>
        </span>
      ),
    });
  }
  if (footerText) {
    segments.push({
      key: 'custom',
      pri: null,
      node: (
        <span className="footer-custom-text min-w-0 truncate text-muted-foreground leading-normal" title={footerText}>
          {footerText}
        </span>
      ),
    });
  }

  const showMetaOnMobile = showFooterMetaOnMobile || Boolean(footerText);

  return (
    <footer className="app-footer sticky bottom-0 z-40 border-t border-border/50 bg-background/85 backdrop-blur-xl pb-safe">
      <div className="footer-neon-line" />
      <div className="site-footer-bar container mx-auto px-3 sm:px-4 py-1.5 sm:py-2">
        <div data-footer-bar className="flex min-h-9 w-full items-center justify-between gap-x-3 gap-y-1 text-muted-foreground">
          <div className="footer-status flex min-w-0 items-center gap-x-4 gap-y-1">
            <WebSocketStatus />
            {fleetMetrics && (fleetMetrics.avgCpu !== null || fleetMetrics.up !== null || fleetMetrics.down !== null) && (
              <FooterFleetMetrics {...fleetMetrics} />
            )}
          </div>
          {segments.length > 0 && (
            <div
              className={cn(
                'footer-meta flex min-w-0 items-center gap-x-2 flex-nowrap overflow-hidden',
                !showMetaOnMobile && 'hidden sm:flex',
              )}
            >
              {segments.map((segment, index) => {
                const sep = separatorPriority(segments, index);
                return (
                  <Fragment key={segment.key}>
                    {sep !== undefined && <FooterSep className={sep == null ? undefined : `footer-pri-${sep}`} />}
                    {segment.node}
                  </Fragment>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </footer>
  );
}