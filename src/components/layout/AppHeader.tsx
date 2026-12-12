import { useCallback, useEffect, useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { AlertTriangle, ChartNoAxesCombined, Check, Fingerprint, Globe, LayoutGrid, LayoutDashboard, List, PanelTop, Settings, Shield, SlidersHorizontal, Table2, User } from 'lucide-react';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { ThemeSwitcher } from '@/components/ThemeSwitcher';
import { ViewTabs, type ViewTab } from '@/components/ViewTabs';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import {
  homeViewPanelId,
  isDashboardViewEnabled,
  prefetchDashboardView,
  useViewMode,
  type ViewMode,
} from '@/contexts/ViewModeContext';
import { useAppConfig } from '@/hooks/useAppConfig';
import { useRovingMenu } from '@/hooks/useRovingMenu';
import { usePrivacyMode } from '@/hooks/usePrivacyMode';
import { cn } from '@/lib/utils';

interface AppHeaderProps {
  siteName: string;
  siteDescription: string;
  logoSrc: string;
  hasCriticalNode: boolean;
}

function ViewMatrixDots(props: { className?: string; 'aria-hidden'?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      {[5, 12, 19].flatMap(y => [5, 12, 19].map(x => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={1.6} />
      )))}
    </svg>
  );
}

const desktopViewIcons: Record<ViewMode, ViewTab<ViewMode>['icon']> = {
  globe: Globe,
  matrix: ViewMatrixDots,
  grid: PanelTop,
  table: Table2,
  uptime: ChartNoAxesCombined,
};

function CriticalLoadBanner({ compact }: { compact?: boolean }) {
  const { t } = useTranslation();

  return (
    <div
      className={cn('flex items-center gap-1.5 px-2 py-0.5 rounded bg-destructive/10 border border-destructive/20 text-xs font-mono text-destructive motion-safe:animate-pulse threat-badge shrink-0', compact && 'mobile-load-badge')}
      title={t('hud.criticalLoadBanner')}
    >
      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden />
      {compact ? (
        <span className="mobile-load-label">{t('hud.criticalLoadShort')}</span>
      ) : (
        <>
          <span className="hidden lg:inline uppercase tracking-widest glitch-text">{t('hud.criticalLoadBanner')}</span>
          <span className="lg:hidden uppercase">{t('hud.criticalLoadShort')}</span>
        </>
      )}
    </div>
  );
}

function MobileAccountTools({ loggedIn, privacyMode, onPrivacy }: {
  loggedIn: boolean;
  privacyMode: boolean;
  onPrivacy: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const menu = useRovingMenu();
  const menuId = useId();
  const openAdmin = () => { window.location.href = '/admin'; };
  const { open: menuOpen, close: closeMenu } = menu;
  const open = loggedIn && menuOpen;
  useEffect(() => {
    if (!loggedIn && menuOpen) closeMenu(false);
  }, [loggedIn, menuOpen, closeMenu]);
  const itemClass = 'mobile-account-item flex w-full min-h-[44px] items-center gap-2 rounded-md px-2 py-1.5 text-left text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]';

  return (
    <div className="relative shrink-0" ref={menu.rootRef} onBlur={e => menu.onBlur(e.relatedTarget)}>
      <Button
        ref={menu.triggerRef} type="button" variant="ghost" size="sm"
        className="h-9 w-9 p-0 hover:bg-muted/50"
        data-mobile-account-trigger="true"
        aria-label={t(loggedIn ? 'action.accountTools' : 'action.admin')}
        aria-haspopup={loggedIn ? 'menu' : undefined}
        aria-expanded={loggedIn ? open : undefined}
        aria-controls={open ? menuId : undefined}
        onClick={loggedIn ? menu.toggle : openAdmin}
        onKeyDown={loggedIn ? menu.onTriggerKey : undefined}
      >
        {loggedIn ? <User className="h-4 w-4" aria-hidden /> : <Settings className="h-4 w-4" aria-hidden />}
      </Button>
      {open && (
        <div id={menuId} ref={menu.menuRef} role="menu" aria-label={t('action.accountTools')}
          className="mobile-account-menu absolute right-0 top-full z-[65] mt-1 rounded-lg border border-border bg-popover shadow-lg"
          onKeyDown={menu.onMenuKey}>
          <button type="button" role="menuitem" tabIndex={-1} className={itemClass} onClick={openAdmin}>
            <Settings size={16} aria-hidden className="shrink-0" /><span>{t('action.admin')}</span>
          </button>
          <button type="button" role="menuitem" tabIndex={-1} className={itemClass}
            onClick={() => { menu.close(); navigate('/theme-settings'); }}>
            <SlidersHorizontal size={16} aria-hidden className="shrink-0" /><span>{t('settings.title')}</span>
          </button>
          <button type="button" role="menuitemcheckbox" aria-checked={privacyMode} tabIndex={-1} className={itemClass} onClick={onPrivacy}>
            <Fingerprint size={16} aria-hidden className="shrink-0" /><span>{t('privacy.label')}</span>
            {privacyMode && <Check size={16} aria-hidden className="shrink-0 ms-auto" />}
          </button>
        </div>
      )}
    </div>
  );
}

function HeaderUtilityControls({ layout }: { layout: 'desktop' | 'mobile' }) {
  const { t } = useTranslation();
  const appConfig = useAppConfig();
  const { privacyMode, togglePrivacyMode } = usePrivacyMode();
  const isDesktop = layout === 'desktop';
  const btnClass = isDesktop ? 'h-7 w-7' : 'h-9 w-9 sm:h-8 sm:w-8';
  const iconClass = isDesktop ? 'h-3.5 w-3.5' : 'h-4 w-4';
  const adminLabel =
    appConfig.isLoggedIn && appConfig.username
      ? `${t('action.admin')}: ${appConfig.username}`
      : t('action.admin');
  const adminTitle = appConfig.isLoggedIn ? (appConfig.username || t('action.admin')) : t('action.admin');

  const privacyButton = (
    <Button
      variant="ghost"
      size="sm"
      onClick={togglePrivacyMode}
      className={cn(
        `${btnClass} p-0 text-xs font-mono cursor-pointer`,
        privacyMode ? 'bg-primary/15 text-primary hover:bg-primary/25' : 'hover:bg-muted/50',
      )}
      title={isDesktop ? undefined : (privacyMode ? t('privacy.on') : t('privacy.off'))}
      aria-label={t('privacy.label')}
      aria-pressed={privacyMode}
    >
      <Fingerprint className={cn(iconClass, privacyMode && 'text-primary')} aria-hidden />
    </Button>
  );

  const themeSettingsButton = (
    <Button
      asChild
      variant="ghost"
      size="sm"
      className={cn(`${btnClass} p-0 text-xs font-mono hover:bg-primary/15 hover:text-primary cursor-pointer`)}
    >
      <Link to="/theme-settings" aria-label={t('settings.title')} title={isDesktop ? undefined : t('settings.title')}>
        <SlidersHorizontal className={iconClass} aria-hidden />
      </Link>
    </Button>
  );

  const adminButton = (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => { window.location.href = '/admin'; }}
      className={cn(`${btnClass} p-0 text-xs font-mono hover:bg-primary/15 hover:text-primary cursor-pointer`)}
      title={isDesktop ? undefined : adminTitle}
      aria-label={adminLabel}
    >
      {appConfig.isLoggedIn
        ? <User className={iconClass} aria-hidden />
        : <Settings className={iconClass} aria-hidden />}
    </Button>
  );

  if (isDesktop) {
    return (
      <div className="header-desktop-utility flex shrink-0 items-center gap-1">
        {/* Keep the read-only controls anchored even before the account check. */}
        <div className="header-account-shortcuts flex items-center gap-1">
          {appConfig.isLoggedIn && (
            <Tooltip>
              <TooltipTrigger asChild>{privacyButton}</TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs font-mono">
                {privacyMode ? t('privacy.on') : t('privacy.off')}
              </TooltipContent>
            </Tooltip>
          )}
          {appConfig.isLoggedIn && (
            <Tooltip>
              <TooltipTrigger asChild>{themeSettingsButton}</TooltipTrigger>
              <TooltipContent side="bottom" className="text-xs font-mono">
                {t('settings.title')}
              </TooltipContent>
            </Tooltip>
          )}
        </div>
        <LanguageSwitcher />
        <ThemeSwitcher />
        <Tooltip>
          <TooltipTrigger asChild>{adminButton}</TooltipTrigger>
          <TooltipContent side="bottom" className="text-xs font-mono">
            {adminTitle}
          </TooltipContent>
        </Tooltip>
      </div>
    );
  }

  return (
    <div className="header-mobile-actions flex items-center gap-1 shrink-0">
      <LanguageSwitcher />
      <ThemeSwitcher />
      <MobileAccountTools loggedIn={appConfig.isLoggedIn} privacyMode={privacyMode} onPrivacy={togglePrivacyMode} />
    </div>
  );
}

export function AppHeader({ siteName, siteDescription, logoSrc, hasCriticalNode }: AppHeaderProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { viewMode, setViewMode } = useViewMode();
  const appConfig = useAppConfig();
  const { themeConfig } = appConfig;

  const isDashboard = location.pathname === '/';
  // The globe names the affected node and metric in its stage notice.
  const showLoadBanner = hasCriticalNode && !(isDashboard && viewMode === 'globe');

  const viewButtons = useMemo<ViewTab<ViewMode>[]>(() => {
    const all: ViewTab<ViewMode>[] = [
      { mode: 'globe', icon: Globe, label: t('view.globe') },
      { mode: 'matrix', icon: LayoutDashboard, label: t('view.matrix') },
      { mode: 'grid', icon: LayoutGrid, label: t('view.grid') },
      { mode: 'table', icon: List, label: t('view.table') },
      { mode: 'uptime', icon: Shield, label: t('view.uptime') },
    ];
    return all.filter(({ mode }) => isDashboardViewEnabled(mode, themeConfig));
  }, [t, themeConfig]);

  const desktopViewButtons = useMemo(() => viewButtons.map(tab => ({
    ...tab,
    icon: desktopViewIcons[tab.mode],
  })), [viewButtons]);

  const handleViewTabChange = useCallback(
    (mode: ViewMode) => {
      setViewMode(mode);
      if (!isDashboard) navigate('/');
    },
    [setViewMode, isDashboard, navigate],
  );

  const handleViewTabHover = useCallback(
    (mode: ViewMode) => {
      if (appConfig.loaded && mode !== viewMode) prefetchDashboardView(mode);
    },
    [appConfig.loaded, viewMode],
  );

  return (
    <header className="app-header sticky top-0 z-50 border-b border-border/50 bg-background/85 backdrop-blur-xl relative pt-safe">
      <div className="hud-scanner-effect" />
      <div className="header-neon-line" />
      <div className="container mx-auto px-3 sm:px-4 relative z-10">
        <div className="island-toolbar hidden sm:flex h-12 items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0 shrink">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="flex min-w-0 items-center gap-2 rounded-sm hover:text-primary transition-colors duration-200 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              title={siteDescription || siteName}
              aria-label={`${t('action.home')}: ${siteName}`}
            >
              <img src={logoSrc} alt="" aria-hidden className="h-7 w-7 shrink-0 rounded-md" />
              <span className="truncate text-xl font-bold font-display">{siteName}</span>
            </button>
            {showLoadBanner && <CriticalLoadBanner />}
          </div>
          <div className="flex min-w-0 items-center gap-3">
            <ViewTabs
              tabs={desktopViewButtons}
              value={viewMode}
              onChange={handleViewTabChange}
              onHoverIntent={handleViewTabHover}
              panelId={isDashboard && appConfig.loaded ? homeViewPanelId : undefined}
              labelBreakpoint="sm"
              className="header-desktop-view-tabs overflow-x-auto scrollbar-none"
            />
            <HeaderUtilityControls layout="desktop" />
          </div>
        </div>

        <div data-mobile-header className="sm:hidden flex items-center justify-between min-h-12 py-1 min-w-0 gap-2">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="min-w-0 flex flex-1 items-center gap-1.5 text-left rounded-sm hover:text-primary transition-colors duration-200 ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            title={siteDescription || siteName}
            aria-label={`${t('action.home')}: ${siteName}`}
          >
            <img src={logoSrc} alt="" aria-hidden className="h-6 w-6 shrink-0 rounded-[0.4rem] ring-1 ring-primary/15" />
            <span className="header-mobile-site-name truncate text-[clamp(1rem,4.6vw,1.125rem)] font-bold font-display leading-none tracking-[-0.02em]">{siteName}</span>
          </button>
          <div className="header-mobile-load-slot" aria-live="polite" aria-atomic="true">
            {showLoadBanner && <CriticalLoadBanner compact />}
          </div>
          <HeaderUtilityControls layout="mobile" />
        </div>
        <div data-mobile-toolbar className="sm:hidden flex items-center justify-between border-t border-border/25 pt-1 pb-2 gap-2 min-w-0">
          <ViewTabs
            tabs={viewButtons}
            value={viewMode}
            onChange={handleViewTabChange}
            onHoverIntent={handleViewTabHover}
            panelId={isDashboard && appConfig.loaded ? homeViewPanelId : undefined}
            labelBreakpoint="always"
            className="min-w-0 max-w-full flex-1 overflow-x-auto scrollbar-none"
          />
        </div>
      </div>
    </header>
  );
}
