import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create } from 'react-test-renderer';

import { cacheService } from '@/frontend/data/CacheService';
import type { AppUpdateRelease } from '@/shared/contracts/appUpdate';

import { StartupUpdateNotice } from '../StartupUpdateNotice';

const release: AppUpdateRelease = {
  channel: 'apk',
  id: 'apk:2.1.0',
  currentVersion: '0.6.4',
  notes: null,
  latestVersion: '2.1.0',
  downloadUrl:
    'https://github.com/CherryHQ/cherry-studio-app/releases/download/v2.1.0/cherry-studio-2.1.0-android.apk',
  checksumUrl: 'https://github.com/CherryHQ/cherry-studio-app/releases/download/v2.1.0/SHA256SUMS',
};

const mockShow = jest.fn();
const mockUpdate = {
  channel: 'apk' as const,
  isEnabled: true,
  check: jest.fn<Promise<unknown>, [AbortSignal?, { force?: boolean }?]>(),
};

jest.mock('@/frontend/data', () => ({
  queryKeys: jest.requireActual('@/frontend/data/queryKeys').queryKeys,
  useBackendModule: () => mockUpdate,
}));
jest.mock('../AppUpdateProvider', () => ({ useShowAppUpdate: () => mockShow }));
jest.mock('@/frontend/appShell/privacy', () => ({ usePrivacyConsentPending: () => false }));
jest.mock('@/frontend/appShell/startup', () => ({ useStartupCoverVisible: () => false }));

async function launch() {
  const client = new QueryClient();
  await act(async () => {
    create(
      <QueryClientProvider client={client}>
        <StartupUpdateNotice />
      </QueryClientProvider>,
    );
  });
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}

beforeEach(() => {
  jest.clearAllMocks();
  cacheService.setPersist('app_update.notified_release', null);
});

test('announces a newly published official release once', async () => {
  mockUpdate.check.mockResolvedValue({ status: 'available', ...release });

  await launch();

  expect(mockShow).toHaveBeenCalledWith(expect.objectContaining({ id: release.id }));
  expect(cacheService.getPersist('app_update.notified_release')).toBe(release.id);
});

test('does not repeat the prompt for a release already announced', async () => {
  cacheService.setPersist('app_update.notified_release', release.id);
  mockUpdate.check.mockResolvedValue({ status: 'available', ...release });

  await launch();

  expect(mockShow).not.toHaveBeenCalled();
});

test('stays silent when the check fails', async () => {
  mockUpdate.check.mockRejectedValue(new Error('Offline'));

  await launch();

  expect(mockShow).not.toHaveBeenCalled();
});
