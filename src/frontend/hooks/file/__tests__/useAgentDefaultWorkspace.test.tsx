import { act, create } from 'react-test-renderer';

import type { ChatTarget } from '@/frontend/appShell/navigation/chat';
import { cacheService } from '@/frontend/data/CacheService';
import {
  markAgentDefaultFolderCleared,
  writeAgentDefaultFolder,
} from '@/frontend/data/utils/agentDefaultFolder';
import type { FileFolder } from '@/shared/data/types/fileLibrary';

import { useAgentDefaultWorkspace } from '../useAgentDefaultWorkspace';

const mockSetParams = jest.fn();

jest.mock('expo-router', () => ({
  useRouter: () => ({ setParams: mockSetParams }),
}));

const folder = (id: string): FileFolder => ({
  id,
  parentId: null,
  name: `folder-${id}`,
  createdAt: 0,
  updatedAt: 0,
  deletedAt: null,
});

type SelectFolder = (id: string | null, options?: { auto?: boolean }) => Promise<void>;

function renderHook(props: {
  agentId: string;
  availableFolders?: FileFolder[];
  draftFolderId: string | null;
  foldersLoaded?: boolean;
  isMinimalAgent?: boolean;
  sessionBindingLoaded?: boolean;
  sessionFolderId?: string | null;
  sessionId?: string;
  sessionKey?: number;
  selectFolder?: SelectFolder;
  target: ChatTarget;
}) {
  let latest: string | null | undefined;
  function Harness(p: typeof props) {
    latest = useAgentDefaultWorkspace({
      agentId: p.agentId,
      availableFolders: p.availableFolders,
      draftFolderId: p.draftFolderId,
      foldersLoaded: p.foldersLoaded,
      isFocused: true,
      isMinimalAgent: p.isMinimalAgent ?? false,
      sessionBindingLoaded: p.sessionBindingLoaded,
      sessionFolderId: p.sessionFolderId,
      sessionId: p.sessionId,
      sessionKey: p.sessionKey ?? 1,
      selectFolder: p.selectFolder,
      target: p.target,
    });
    return null;
  }
  const tree = create(<Harness {...props} />);
  return {
    latest: () => latest,
    rerender: (next: typeof props) => act(() => tree.update(<Harness {...next} />)),
    unmount: () => act(() => tree.unmount()),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  cacheService.setPersist('agent.default_folder', {});
  cacheService.setPersist('agent.default_folder_cleared', {});
});

afterEach(() => {
  cacheService.setPersist('agent.default_folder', {});
  cacheService.setPersist('agent.default_folder_cleared', {});
});

test('seeds a fresh draft with the Agent default folder and sets workspaceDraftId', async () => {
  const f1 = folder('00000000-0000-7000-8000-000000000001');
  writeAgentDefaultFolder('agent-1', f1.id);
  const hook = renderHook({
    agentId: 'agent-1',
    availableFolders: [f1],
    draftFolderId: null,
    target: { kind: 'draft', agentId: 'agent-1' },
  });
  await act(async () => {});

  expect(hook.latest()).toBe(f1.id);
  expect(mockSetParams).toHaveBeenCalledWith(
    expect.objectContaining({
      agentId: 'agent-1',
      workspaceDraftId: expect.any(String),
    }),
  );
  const draftId = mockSetParams.mock.calls[0][0].workspaceDraftId as string;
  expect(cacheService.get(`chat.draft_workspace.${draftId}`)).toBe(f1.id);

  // User explicitly clears the folder ("None"): must NOT re-seed the default.
  hook.rerender({
    agentId: 'agent-1',
    availableFolders: [f1],
    draftFolderId: null,
    target: { kind: 'draft', agentId: 'agent-1', workspaceDraftId: draftId },
  });
  await act(async () => {});
  expect(hook.latest()).toBeNull();
  expect(cacheService.get(`chat.draft_workspace.${draftId}`)).toBe(f1.id);
  hook.unmount();
});

test('re-seeds when a second new chat drops the route workspace id', async () => {
  const f1 = folder('00000000-0000-7000-8000-000000000001');
  writeAgentDefaultFolder('agent-1', f1.id);
  const hook = renderHook({
    agentId: 'agent-1',
    availableFolders: [f1],
    draftFolderId: null,
    target: { kind: 'draft', agentId: 'agent-1' },
  });
  await act(async () => {});
  const firstDraftId = mockSetParams.mock.calls[0][0].workspaceDraftId as string;

  // The header's new-chat action keeps the same draft Agent and only clears the
  // workspace id, so the composer key stays put while the draft itself is new.
  mockSetParams.mockClear();
  hook.rerender({
    agentId: 'agent-1',
    availableFolders: [f1],
    draftFolderId: null,
    target: { kind: 'draft', agentId: 'agent-1' },
  });
  await act(async () => {});

  expect(mockSetParams).toHaveBeenCalledWith(
    expect.objectContaining({ agentId: 'agent-1', workspaceDraftId: expect.any(String) }),
  );
  const secondDraftId = mockSetParams.mock.calls[0][0].workspaceDraftId as string;
  expect(secondDraftId).not.toBe(firstDraftId);
  expect(cacheService.get(`chat.draft_workspace.${secondDraftId}`)).toBe(f1.id);
  expect(hook.latest()).toBe(f1.id);
  hook.unmount();
});

test('does not seed minimal mode Agents', async () => {
  const f1 = folder('00000000-0000-7000-8000-000000000001');
  writeAgentDefaultFolder('agent-1', f1.id);
  const minimal = renderHook({
    agentId: 'agent-1',
    availableFolders: [f1],
    draftFolderId: null,
    isMinimalAgent: true,
    target: { kind: 'draft', agentId: 'agent-1' },
  });
  await act(async () => {});
  expect(minimal.latest()).toBeNull();
  expect(mockSetParams).not.toHaveBeenCalled();
  minimal.unmount();

  const existing = renderHook({
    agentId: 'agent-1',
    availableFolders: [f1],
    draftFolderId: null,
    sessionId: 'session-1',
    target: { kind: 'session', sessionId: 'session-1' },
  });
  await act(async () => {});
  expect(existing.latest()).toBeUndefined();
  existing.unmount();
});

test('waits for the folder catalog instead of marking a cold-start draft as seeded', async () => {
  const f1 = folder('00000000-0000-7000-8000-000000000001');
  writeAgentDefaultFolder('agent-1', f1.id);
  const hook = renderHook({
    agentId: 'agent-1',
    availableFolders: [],
    draftFolderId: null,
    foldersLoaded: false,
    target: { kind: 'draft', agentId: 'agent-1' },
  });
  await act(async () => {});

  expect(mockSetParams).not.toHaveBeenCalled();
  expect(hook.latest()).toBeNull();

  hook.rerender({
    agentId: 'agent-1',
    availableFolders: [f1],
    draftFolderId: null,
    foldersLoaded: true,
    target: { kind: 'draft', agentId: 'agent-1' },
  });
  await act(async () => {});

  expect(hook.latest()).toBe(f1.id);
  expect(mockSetParams).toHaveBeenCalledWith(
    expect.objectContaining({ workspaceDraftId: expect.any(String) }),
  );
  hook.unmount();
});

test('binds the Agent default to an existing session without a folder', async () => {
  const f1 = folder('00000000-0000-7000-8000-000000000002');
  writeAgentDefaultFolder('agent-1', f1.id);
  const selectFolder = jest.fn<Promise<void>, [string | null, { auto?: boolean }?]>(async () => {});
  const hook = renderHook({
    agentId: 'agent-1',
    availableFolders: [f1],
    draftFolderId: null,
    sessionFolderId: null,
    sessionId: 'session-1',
    selectFolder,
    target: { kind: 'session', sessionId: 'session-1' },
  });
  await act(async () => {});

  expect(selectFolder).toHaveBeenCalledWith(f1.id, { auto: true });
  hook.unmount();
});

test('respects a session folder the user cleared on purpose', async () => {
  const f1 = folder('00000000-0000-7000-8000-000000000003');
  writeAgentDefaultFolder('agent-1', f1.id);
  markAgentDefaultFolderCleared('session-2', true);
  const selectFolder = jest.fn(async () => {});
  const hook = renderHook({
    agentId: 'agent-1',
    availableFolders: [f1],
    draftFolderId: null,
    sessionFolderId: null,
    sessionId: 'session-2',
    selectFolder,
    target: { kind: 'session', sessionId: 'session-2' },
  });
  await act(async () => {});

  expect(selectFolder).not.toHaveBeenCalled();
  hook.unmount();
});
