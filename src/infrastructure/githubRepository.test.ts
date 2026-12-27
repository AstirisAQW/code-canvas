import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { summarizeSubfolders } from '../domain/github/githubTreeFilter';
import {
  downloadGitHubFiles,
  GitHubLoadError,
  inspectGitHubFolder,
  inspectGitHubRepository,
  isFolderListComplete,
} from './githubRepository';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
}

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe('githubRepository', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('window', { sessionStorage: createMemoryStorage() });
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('folds leading subpath segments into branch names with slashes and downloads files', async () => {
    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/git/trees/feat?recursive=1')) {
        return jsonResponse({ message: 'Not Found' }, 404);
      }
      if (url.endsWith('/repos/org/app')) {
        return jsonResponse({ default_branch: 'main' });
      }
      if (url.endsWith('/git/trees/feat/login?recursive=1')) {
        return jsonResponse({
          truncated: false,
          tree: [{ path: 'src/index.ts', type: 'blob', size: 24 }],
        });
      }
      if (url.endsWith('/org/app/feat/login/src/index.ts')) {
        return new Response('export const ok = true;', { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const inspection = await inspectGitHubRepository({
      owner: 'org',
      repo: 'app',
      branch: 'feat',
      subpath: 'login/src',
    });

    expect(inspection.branch).toBe('feat/login');
    expect(inspection.initialSubpath).toBe('src');
    expect(inspection.matched).toHaveLength(1);

    const downloaded = await downloadGitHubFiles(inspection, { subpath: inspection.initialSubpath });
    expect(downloaded.files).toEqual([
      {
        name: 'index.ts',
        path: '/index.ts',
        content: 'export const ok = true;',
        language: 'typescript',
      },
    ]);
  });

  it('maps 403 rate limits with reset timestamp, 404 missing repo, and 409 empty repo', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ message: 'rate limit' }, 403, {
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': '1700000000',
      }),
    );

    await expect(inspectGitHubRepository({ owner: 'a', repo: 'b' })).rejects.toMatchObject({
      code: 'rate_limited',
      resetAt: 1700000000 * 1000,
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'Not Found' }, 404));
    await expect(inspectGitHubRepository({ owner: 'a', repo: 'missing' })).rejects.toMatchObject({
      code: 'not_found',
    });

    fetchMock.mockResolvedValueOnce(jsonResponse({ default_branch: 'main' }));
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: 'Git Repository is empty.' }, 409));
    await expect(inspectGitHubRepository({ owner: 'a', repo: 'empty' })).rejects.toBeInstanceOf(
      GitHubLoadError,
    );
  });

  it('reports a missing folder, but opens a folder without supported files', async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse({ truncated: false, tree: [{ path: 'assets/logo.png', type: 'blob', size: 9 }] }),
    );
    const target = { owner: 'org', repo: 'folders', branch: 'main' };

    await expect(inspectGitHubRepository({ ...target, subpath: 'asset' })).rejects.toMatchObject({
      code: 'invalid_folder',
      message: 'Folder "asset" was not found in "org/folders".',
    });
    const assets = await inspectGitHubRepository({ ...target, subpath: 'assets' });
    expect(assets.matched).toEqual([]);
  });

  it('reuses cached tree within TTL and refreshes after expiry', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

    fetchMock.mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/git/trees/main?recursive=1')) {
        return jsonResponse({
          truncated: false,
          tree: [
            { path: 'src', type: 'tree', sha: 'dir-sha', url: 'https://api.github.com/...' },
            { path: 'src/a.ts', type: 'blob', size: 10, sha: 'blob-sha', mode: '100644', url: 'https://api.github.com/...' },
          ],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    const first = await inspectGitHubRepository({ owner: 'org', repo: 'cached', branch: 'main' });
    expect(first.tree).toEqual([{ path: 'src/a.ts', type: 'blob', size: 10 }]);
    await inspectGitHubRepository({ owner: 'org', repo: 'cached', branch: 'main' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(5 * 60 * 1000 + 1000);
    await inspectGitHubRepository({ owner: 'org', repo: 'cached', branch: 'main' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('propagates AbortError immediately when signal is aborted', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      inspectGitHubRepository({ owner: 'org', repo: 'app' }, { signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('downloads the configs above the opened folder and the configs they extend', async () => {
    const contents: Record<string, string> = {
      'web/src/pages/a.ts': "import '@/ui';",
      'web/tsconfig.json': '{ "extends": "../config/base.json" }',
      'config/base.json': '{ "extends": "./missing.json" }',
    };
    fetchMock.mockImplementation(async (input) => {
      const path = String(input).split('/org/app/main/')[1];
      return path in contents
        ? new Response(contents[path])
        : new Response('Unavailable', { status: 503 });
    });
    const tree = [...Object.keys(contents), 'tsconfig.json', 'api/tsconfig.json'].map((path) => ({
      path,
      type: 'blob',
      size: 20,
    }));

    const result = await downloadGitHubFiles(
      {
        owner: 'org',
        repo: 'app',
        branch: 'main',
        truncated: false,
        tree,
        matched: [],
        summary: { skippedLarge: 0, skippedUnsupported: 0, readErrors: 0 },
      },
      { subpath: 'web/src' },
    );

    expect(result.files.map((file) => file.path)).toEqual(['/pages/a.ts']);
    expect(result.summary.readErrors).toBe(0);
    expect(result.aliasConfigs).toEqual({
      root: '/web/src',
      files: [
        { path: '/config/base.json', content: contents['config/base.json'] },
        { path: '/web/tsconfig.json', content: contents['web/tsconfig.json'] },
      ],
    });
    const urls = fetchMock.mock.calls.map(([input]) => String(input));
    expect(urls.some((url) => url.endsWith('/api/tsconfig.json'))).toBe(false);
  });

  it('throws a network error when every matched raw file download fails', async () => {
    fetchMock.mockResolvedValue(new Response('Forbidden', { status: 503 }));

    await expect(
      downloadGitHubFiles({
        owner: 'org',
        repo: 'app',
        branch: 'main',
        truncated: false,
        tree: [{ path: 'src/a.ts', type: 'blob', size: 20 }],
        matched: [{ repoPath: 'src/a.ts', workspacePath: '/src/a.ts', name: 'a.ts', size: 20 }],
        summary: { skippedLarge: 0, skippedUnsupported: 0, readErrors: 0 },
      }),
    ).rejects.toMatchObject({ code: 'network' });
  });

  describe('when GitHub cuts off the file list', () => {
    const blob = (path: string) => ({ path, type: 'blob', size: 10 });
    const folder = (path: string) => ({ path, type: 'tree' });
    const lists: Record<string, unknown> = {
      'main?recursive=1': { truncated: true, tree: [blob('big/a.ts')] },
      main: { tree: [folder('big'), folder('src'), blob('tsconfig.json')] },
      'main:src?recursive=1': { truncated: false, tree: [blob('b.ts'), blob('ui/c.ts')] },
      'main:big?recursive=1': { truncated: true, tree: [blob('a.ts'), blob('b.ts')] },
      'main:big': { tree: [folder('z')] },
    };
    const target = { owner: 'org', repo: 'huge', branch: 'main' };

    beforeEach(() => {
      fetchMock.mockImplementation(async (input) => {
        const url = String(input);
        const list = url.split('/git/trees/')[1];
        if (list === undefined) return new Response('export {};');
        return list in lists ? jsonResponse(lists[list]) : jsonResponse({}, 404);
      });
    });

    it('lists every top folder and reads the chosen folder again', async () => {
      const root = await inspectGitHubRepository(target);
      expect(summarizeSubfolders(root.tree).folders.map(({ name }) => name)).toEqual(['big', 'src']);
      expect(isFolderListComplete(root)).toBe(false);

      const src = await inspectGitHubFolder(root, 'src');
      expect(src.matched.map((file) => file.workspacePath)).toEqual(['/b.ts', '/ui/c.ts']);
      expect(isFolderListComplete(src, 'src/ui')).toBe(true);
      expect(isFolderListComplete(src, 'srcs')).toBe(false);

      const { files, summary, aliasConfigs } = await downloadGitHubFiles(src, { subpath: 'src' });
      expect(files).toHaveLength(2);
      expect(summary.listIncomplete).toBeUndefined();
      expect(aliasConfigs.files.map((config) => config.path)).toEqual(['/tsconfig.json']);
    });

    it('warns when the list of the chosen folder is cut off too', async () => {
      const big = await inspectGitHubRepository({ ...target, subpath: 'big' });
      expect(big.matched).toHaveLength(2);
      expect(summarizeSubfolders(big.tree, 'big').folders).toEqual([
        { name: 'z', subpath: 'big/z', fileCount: 0 },
      ]);
      const { summary } = await downloadGitHubFiles(big, { subpath: 'big' });
      expect(summary.listIncomplete).toBe(true);
    });

    it('reports a folder that does not exist', async () => {
      await expect(inspectGitHubRepository({ ...target, subpath: 'nope' })).rejects.toMatchObject({
        code: 'invalid_folder',
      });
    });
  });
});
