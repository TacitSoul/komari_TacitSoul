import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useMatch } from 'react-router-dom';
import { useNodesContext } from '@/contexts/NodesContext';
import { resolvePublicNodeRoute } from '@/lib/publicNodeRoute';

export function PageTitle({ siteName }: { siteName: string }) {
  const { t } = useTranslation();
  const home = useMatch('/');
  const detail = useMatch('/node/:uuid');
  const network = useMatch('/node/:uuid/network');
  const settings = useMatch('/theme-settings');
  const roster = useNodesContext(); // Intentionally the privacy-masked names used on screen.
  const nodeMatch = network ?? detail;
  const nodeRoute = nodeMatch ? resolvePublicNodeRoute(nodeMatch.params.uuid, roster) : null;

  let page = '';
  if (nodeRoute) {
    const type = network ? t('label.networkDetail') : t('documentTitle.nodeDetail');
    if (nodeRoute.state === 'visible') {
      page = t('documentTitle.nodePage', { name: nodeRoute.node.name, type });
    } else if (nodeRoute.state === 'loading') page = type;
    else page = t(`routeNotice.${nodeRoute.state}Title`);
  } else if (settings) page = t('settings.title');
  else if (!home) page = t('routeNotice.pageTitle');

  const title = page ? t('documentTitle.withSite', { page, site: siteName }) : siteName;
  useEffect(() => {
    document.title = title;
  }, [title]);

  return null;
}