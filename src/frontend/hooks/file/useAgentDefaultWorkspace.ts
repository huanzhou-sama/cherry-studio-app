import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { v7 as uuidv7 } from 'uuid';

import { chatRouteParams, type ChatTarget } from '@/frontend/appShell/navigation/chat';
import { cacheService } from '@/frontend/data/CacheService';
import {
  isAgentDefaultFolderCleared,
  resolveAgentDefaultFolder,
} from '@/frontend/data/utils/agentDefaultFolder';
import type { FileFolder } from '@/shared/data/types/fileLibrary';

type SelectFolder = (folderId: string | null, options?: { auto?: boolean }) => Promise<void>;

/**
 * Seeds a draft chat's workspace from the Agent's default folder once per Agent
 * selection, without overwriting a manual pick or an explicit clear ("None").
 *
 * It also binds that default to an existing session that still has no folder, so
 * a conversation opened later lands in the Agent's workspace as well. A folder
 * the user cleared on purpose is remembered and never re-applied.
 */
export function useAgentDefaultWorkspace({
  agentId,
  availableFolders,
  draftFolderId,
  foldersLoaded = true,
  isFocused,
  isMinimalAgent,
  sessionBindingLoaded = true,
  sessionFolderId,
  sessionId,
  sessionKey,
  selectFolder,
  target,
}: {
  agentId: string | undefined;
  availableFolders: readonly FileFolder[] | undefined;
  draftFolderId: string | null | undefined;
  /** False while the library folder catalog is still loading (cold start). */
  foldersLoaded?: boolean;
  isFocused: boolean;
  isMinimalAgent: boolean;
  /** False while a session's workspace binding is still loading. */
  sessionBindingLoaded?: boolean;
  sessionFolderId?: string | null;
  sessionId: string | undefined;
  sessionKey: number;
  selectFolder?: SelectFolder;
  target: ChatTarget;
}): string | null | undefined {
  const defaultAgentFolder = useMemo(() => {
    if (isMinimalAgent) return undefined;
    return resolveAgentDefaultFolder(agentId, availableFolders);
  }, [agentId, availableFolders, isMinimalAgent]);

  const router = useRouter() as {
    setParams?: (params: Record<string, string | undefined>) => void;
  };
  const seededDraftFolderRef = useRef<
    | {
        sessionKey: number;
        agentId?: string;
        folderId: string | null;
        workspaceDraftId?: string;
      }
    | undefined
  >(undefined);
  const draftWorkspaceId = target.kind === 'draft' ? target.workspaceDraftId : undefined;
  const selectFolderRef = useRef(selectFolder);
  useEffect(() => {
    selectFolderRef.current = selectFolder;
  });

  useEffect(() => {
    if (target.kind !== 'draft' || !isFocused || isMinimalAgent) return;
    const prev = seededDraftFolderRef.current;
    // The header's "new chat" action keeps the same draft Agent but clears the
    // route's workspace id; that is a different draft and must be seeded again.
    if (
      prev?.sessionKey === sessionKey &&
      prev.agentId === agentId &&
      prev.workspaceDraftId === draftWorkspaceId
    )
      return;

    const targetFolderId = defaultAgentFolder?.id ?? null;
    // The catalog may still be loading on a cold start. Recording "seeded
    // without a folder" here would permanently skip the default, so wait.
    if (!targetFolderId && !draftWorkspaceId && !foldersLoaded) return;

    const canReplace =
      !draftFolderId || (prev?.sessionKey === sessionKey && draftFolderId === prev.folderId);
    if (!canReplace) {
      seededDraftFolderRef.current = {
        sessionKey,
        agentId,
        folderId: draftFolderId,
        workspaceDraftId: draftWorkspaceId,
      };
      return;
    }
    if (!targetFolderId && !draftWorkspaceId) {
      seededDraftFolderRef.current = {
        sessionKey,
        agentId,
        folderId: null,
        workspaceDraftId: draftWorkspaceId,
      };
      return;
    }

    const nextDraftId = draftWorkspaceId ?? uuidv7();
    const seedRecordKey = `agent_folder_seed:${nextDraftId}`;
    if (cacheService.getCasual<string>(seedRecordKey) === (agentId ?? '')) {
      seededDraftFolderRef.current = {
        sessionKey,
        agentId,
        folderId: draftFolderId ?? null,
        workspaceDraftId: draftWorkspaceId,
      };
      return;
    }

    cacheService.set(`chat.draft_workspace.${nextDraftId}`, targetFolderId);
    cacheService.setCasual(seedRecordKey, agentId ?? '');
    seededDraftFolderRef.current = {
      sessionKey,
      agentId,
      folderId: targetFolderId,
      workspaceDraftId: nextDraftId,
    };
    if (!draftWorkspaceId && targetFolderId && typeof router.setParams === 'function') {
      router.setParams(chatRouteParams({ ...target, workspaceDraftId: nextDraftId }));
    }
  }, [
    agentId,
    defaultAgentFolder,
    draftFolderId,
    draftWorkspaceId,
    foldersLoaded,
    isFocused,
    isMinimalAgent,
    router,
    sessionKey,
    target,
  ]);

  // Existing sessions without a folder inherit the Agent default once; the
  // ref keeps the effect from re-firing while the PATCH is still in flight.
  const filledSessionRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!sessionId || !isFocused || isMinimalAgent) return;
    if (!sessionBindingLoaded || !foldersLoaded) return;
    if (sessionFolderId) return;
    if (isAgentDefaultFolderCleared(sessionId)) return;
    const folderId = defaultAgentFolder?.id;
    if (!folderId) return;
    if (filledSessionRef.current === sessionId) return;
    filledSessionRef.current = sessionId;
    void selectFolderRef.current?.(folderId, { auto: true }).catch(() => {
      filledSessionRef.current = undefined;
    });
  }, [
    defaultAgentFolder,
    foldersLoaded,
    isFocused,
    isMinimalAgent,
    sessionBindingLoaded,
    sessionFolderId,
    sessionId,
  ]);

  if (sessionId) return undefined;
  const isDraftFolderSeeded =
    Boolean(draftWorkspaceId) &&
    cacheService.getCasual<string>(`agent_folder_seed:${draftWorkspaceId}`) === (agentId ?? '');
  return isDraftFolderSeeded
    ? (draftFolderId ?? null)
    : (draftFolderId ?? defaultAgentFolder?.id ?? null);
}
