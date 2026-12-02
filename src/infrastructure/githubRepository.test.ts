import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  downloadGitHubFiles,
  GitHubLoadError,
  inspectGitHubRepository,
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
});
