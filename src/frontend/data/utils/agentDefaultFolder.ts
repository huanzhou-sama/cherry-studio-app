import type { FileFolder } from '@/shared/data/types/fileLibrary';

import { cacheService } from '../CacheService';

const KEY = 'agent.default_folder';
const CLEARED_KEY = 'agent.default_folder_cleared';
/** Keep the per-session opt-out bounded; older entries stop mattering. */
const CLEARED_LIMIT = 500;

/** Agent-level default library folder, persisted so it survives restarts. */
export function readAgentDefaultFolder(agentId: string | undefined): string | null {
  if (!agentId) return null;
  return cacheService.getPersist(KEY)[agentId] ?? null;
}

/** Resolves the binding only while the folder still exists in the library. */
export function resolveAgentDefaultFolder(
  agentId: string | undefined,
  folders: readonly FileFolder[] | undefined,
): FileFolder | undefined {
  const id = readAgentDefaultFolder(agentId);
  return id ? folders?.find((folder) => folder.id === id) : undefined;
}

export function writeAgentDefaultFolder(
  agentId: string,
  folderId: string | null | undefined,
): void {
  const all = { ...cacheService.getPersist(KEY) };
  if (folderId) all[agentId] = folderId;
  else delete all[agentId];
  cacheService.setPersist(KEY, all);
}

export function forgetAgentDefaultFolder(agentId: string | undefined): void {
  if (!agentId) return;
  writeAgentDefaultFolder(agentId, null);
}

/** True when the user cleared the folder for this session on purpose. */
export function isAgentDefaultFolderCleared(sessionId: string | undefined): boolean {
  if (!sessionId) return false;
  return cacheService.getPersist(CLEARED_KEY)[sessionId] === true;
}

/**
 * Records an explicit clear so the Agent default is not re-applied on the next
 * open; picking a folder again lifts the opt-out.
 */
export function markAgentDefaultFolderCleared(sessionId: string, cleared: boolean): void {
  const all = { ...cacheService.getPersist(CLEARED_KEY) };
  if (cleared) all[sessionId] = true;
  else delete all[sessionId];
  const ids = Object.keys(all);
  for (const id of ids.slice(0, Math.max(0, ids.length - CLEARED_LIMIT))) delete all[id];
  cacheService.setPersist(CLEARED_KEY, all);
}
