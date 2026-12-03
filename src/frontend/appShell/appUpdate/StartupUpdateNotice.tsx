import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { usePrivacyConsentPending } from '@/frontend/appShell/privacy';
import { useStartupCoverVisible } from '@/frontend/appShell/startup';
import { useBackendModule } from '@/frontend/data';
import { cacheService } from '@/frontend/data/CacheService';

import { useShowAppUpdate } from './AppUpdateProvider';
import { appUpdateQueryOptions } from './appUpdateQueries';

/**
 * Announces a newly published official release once per version, so a fork build
 * notices upstream releases without OTA. The official package is signed with a
 * different key, so the dialog only links to the release page and stays
 * dismissible.
 */
export function StartupUpdateNotice(): null {
  const appUpdate = useBackendModule('appUpdate');
  const queryClient = useQueryClient();
  const privacyPending = usePrivacyConsentPending();
  const coverVisible = useStartupCoverVisible();
  const show = useShowAppUpdate();
  const started = useRef(false);

  useEffect(() => {
    if (!appUpdate.isEnabled || privacyPending || coverVisible || started.current) return;
    started.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const result = await queryClient.fetchQuery(appUpdateQueryOptions(appUpdate));
        if (cancelled || result.status !== 'available') return;
        if (cacheService.getPersist('app_update.notified_release') === result.id) return;
        cacheService.setPersist('app_update.notified_release', result.id);
        show(result);
      } catch {
        // A background check must never disturb startup.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [appUpdate, coverVisible, privacyPending, queryClient, show]);

  return null;
}
