import { useToast } from '@cherrystudio/ui/components';
import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useBackendModule } from '@/frontend/data';
import {
  dropStaleAgentDefaultSsh,
  ensureAgentDefaultSsh,
  readAgentDefaultSsh,
} from '@/frontend/data/utils/agentDefaultSsh';
import { SshError } from '@/shared/data/types/ssh';

/** Reports a failed default attach once per mount and drops only stale bindings. */
export function useAgentDefaultSshFailure() {
  const { toast } = useToast();
  const { t } = useTranslation();
  const warned = useRef<string | undefined>(undefined);
  return useCallback(
    (agentId: string | undefined, error: unknown) => {
      dropStaleAgentDefaultSsh(agentId, error);
      const key = `${agentId ?? ''}:${error instanceof SshError ? error.code : 'connection'}`;
      if (warned.current === key) return;
      warned.current = key;
      toast.show({ label: t('ssh.defaultProfile.invalid'), variant: 'warning' });
    },
    [t, toast],
  );
}

/**
 * Silently attaches an Agent's default SSH profile when its chat context is
 * active, or requests a draft context ID when a brand-new draft has none yet.
 */
export function useAgentDefaultSsh({
  agentId,
  contextId,
  enabled,
  ensureDraftContext,
}: {
  agentId: string | undefined;
  contextId: string | undefined;
  enabled: boolean;
  ensureDraftContext?: () => void;
}) {
  const ssh = useBackendModule('ssh');
  const reportFailure = useAgentDefaultSshFailure();
  const requestDraftContext = useEffectEvent(() => ensureDraftContext?.());

  useEffect(() => {
    if (!enabled || !agentId) return;
    const defaultSsh = readAgentDefaultSsh(agentId);
    if (!defaultSsh) return;
    if (!contextId) {
      requestDraftContext();
      return;
    }
    void ensureAgentDefaultSsh(ssh, agentId, contextId, reportFailure);
  }, [agentId, contextId, enabled, ssh]);
}
