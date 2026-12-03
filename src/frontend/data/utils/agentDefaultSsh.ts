import { SshError, type SshReference, type SshTarget } from '@/shared/data/types/ssh';

import { cacheService } from '../CacheService';

const KEY = 'agent.default_ssh';

/**
 * Agent-level default SSH binding, persisted so it survives restarts.
 *
 * Kept outside the Agent record on purpose: it is a device-local convenience for
 * a personal build, so it needs no schema migration or policy surface.
 */
export function readAgentDefaultSsh(agentId: string | undefined): SshReference | null {
  if (!agentId) return null;
  const entry = cacheService.getPersist(KEY)[agentId];
  return entry ? { id: entry.id, revision: entry.revision } : null;
}

export function writeAgentDefaultSsh(
  agentId: string,
  reference: SshReference | null | undefined,
): void {
  const all = { ...cacheService.getPersist(KEY) };
  if (reference) all[agentId] = { id: reference.id, revision: reference.revision };
  else delete all[agentId];
  cacheService.setPersist(KEY, all);
}

export function forgetAgentDefaultSsh(agentId: string | undefined): void {
  if (!agentId) return;
  writeAgentDefaultSsh(agentId, null);
}

/** An Agent binding pointing at a deleted profile is useless; drop it on the spot. */
export function dropStaleAgentDefaultSsh(agentId: string | undefined, error: unknown) {
  if (error instanceof SshError && (error.code === 'changed' || error.code === 'not-found'))
    forgetAgentDefaultSsh(agentId);
}

type SshTargetPort = {
  getTarget(contextId: string): SshTarget | null;
  selectTarget(contextId: string, reference: SshReference | null): Promise<void>;
};

/**
 * Attaches the Agent's default SSH target when the context has none yet.
 * Failures are reported instead of swallowed: a disabled or re-keyed profile
 * used to leave the chat silently without any SSH tools.
 */
export async function ensureAgentDefaultSsh(
  ssh: SshTargetPort,
  agentId: string | undefined,
  contextId: string | undefined,
  onFailure?: (agentId: string | undefined, error: unknown) => void,
): Promise<boolean> {
  if (!contextId || ssh.getTarget(contextId)) return false;
  const reference = readAgentDefaultSsh(agentId);
  if (!reference) return false;
  try {
    await ssh.selectTarget(contextId, reference);
    return true;
  } catch (error) {
    onFailure?.(agentId, error);
    return false;
  }
}
