import { Component, useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

function ViewLoadError({ onDismiss }: { onDismiss?: () => void }) {
  const { t } = useTranslation();
  const dismissButton = useRef<HTMLButtonElement>(null);

  // A failed modal becomes a non-blocking notice; keep its dismissal keyboard-accessible.
  useEffect(() => {
    const button = dismissButton.current;
    if (!button) return;
    const opener = document.activeElement;
    button.focus({ preventScroll: true });
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected &&
          (document.activeElement === button || document.activeElement === document.body)) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <div className={cn(
      'rounded-lg border border-border/50 bg-card p-4',
      onDismiss && 'fixed z-[60] bottom-[calc(env(safe-area-inset-bottom,0px)+4rem)] left-3 right-3 sm:left-auto sm:max-w-sm shadow-xl',
    )}>
      <div role="alert" className="space-y-1">
        <p className="text-sm font-semibold">{t('viewLoadError.title')}</p>
        <p className="text-sm text-muted-foreground">{t('viewLoadError.guidance')}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => window.location.reload()}>
          {t('viewLoadError.reload')}
        </Button>
        {onDismiss && (
          <Button ref={dismissButton} type="button" variant="ghost" size="sm" onClick={onDismiss}>
            {t('action.close')}
          </Button>
        )}
      </div>
    </div>
  );
}

interface LazyLoadBoundaryProps {
  children: ReactNode;
  onDismiss?: () => void;
}

/** Contain lazy content failures without replacing the rest of the page. */
class LazyLoadBoundary extends Component<LazyLoadBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    // React.lazy retains rejected imports; retry by explicitly reloading after reconnecting.
    return this.state.failed ? <ViewLoadError onDismiss={this.props.onDismiss} /> : this.props.children;
  }
}

export { LazyLoadBoundary };