import { useState, useEffect } from 'react';
import { apiService } from '@/services/api';

export function useSiteMeta() {
  // Komari substitutes the site title in the HTML before the public API responds.
  const [siteName, setSiteName] = useState(() =>
    typeof document !== 'undefined' && document.title ? document.title : 'Komari Monitor',
  );
  const [siteDescription, setSiteDescription] = useState('');
  const [version, setVersion] = useState('');

  useEffect(() => {
    const init = async () => {
      try {
        const [publicSettings, versionInfo] = await Promise.all([
          apiService.getPublicSettings(),
          apiService.getVersion(),
        ]);
        if (publicSettings?.sitename) setSiteName(publicSettings.sitename as string);
        if (publicSettings?.description) setSiteDescription(publicSettings.description as string);
        if (versionInfo?.version) setVersion(versionInfo.version);
      } catch {
        /* keep defaults when public API is unreachable */
      }
    };
    init();
  }, []);

  return { siteName, siteDescription, version };
}
