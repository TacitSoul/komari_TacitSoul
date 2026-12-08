import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ViewLoadingFallback } from '@/components/ViewLoadingFallback';
import { useNodesContext } from '@/contexts/NodesContext';
import { resolvePublicNodeRoute } from '@/lib/publicNodeRoute';
import type { ReactNode } from 'react';

export function RouteNotice({ reason = 'page', retry }: { reason?: 'page' | 'node' | 'lookup'; retry?: () => void }) {
  const { t } = useTranslation();
  return (
    <section className="mx-auto max-w-xl rounded-lg border border-border bg-card p-5 sm:p-7" aria-labelledby="route-notice-title">
      <h1 id="route-notice-title" className="text-lg font-semibold">{t(`routeNotice.${reason}Title`)}</h1>
      <p className="mt-2 text-sm text-muted-foreground" role={reason === 'lookup' ? 'status' : undefined}>{t(`routeNotice.${reason}Body`)}</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Link to="/" className="inline-flex min-h-11 items-center rounded-md border border-border px-3 text-sm text-primary focus-visible:ring-2 focus-visible:ring-ring">{t('action.home')}</Link>
        {retry && <button type="button" className="min-h-11 rounded-md border border-border px-3 text-sm text-foreground focus-visible:ring-2 focus-visible:ring-ring" onClick={retry}>{t('action.retry')}</button>}
      </div>
    </section>
  );
}

export function RequireVisibleNode({ uuid, children }: { uuid?: string; children: ReactNode }) {
  const roster = useNodesContext();
  const { state } = resolvePublicNodeRoute(uuid, roster);
  if (state === 'visible') return children;
  if (state === 'loading') return <ViewLoadingFallback />;
  return <RouteNotice reason={state} retry={state === 'lookup' ? () => void roster.refreshNodes() : undefined} />;
}
