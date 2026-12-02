import {
  filterGitHubTree,
  type FilteredGitHubFile,
  type GitHubTreeEntry,
} from '../domain/github/githubTreeFilter';
import {
  formatGitHubDisplayName,
  normalizeGitHubSubpath,
  type GitHubRepoTarget,
} from '../domain/github/githubUrl';
import type { FileNodeData, WorkspaceLoadSummary } from '../domain/types';
import {
  getLanguageForExtension,
  MAX_FILE_SIZE_BYTES,
  READ_CONCURRENCY,
} from '../domain/workspace/filePolicy';
import { runWithConcurrency, throwIfAborted } from './concurrency';

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com';
const TREE_CACHE_TTL_MS = 5 * 60 * 1000;

export type GitHubErrorCode =
  | 'not_found'
  | 'rate_limited'
  | 'invalid_branch'
  | 'empty_repo'
  | 'network';

export class GitHubLoadError extends Error {
  readonly code: GitHubErrorCode;
  readonly resetAt?: number;

  constructor(code: GitHubErrorCode, message: string, resetAt?: number) {
    super(message);
    this.name = 'GitHubLoadError';
    this.code = code;
    this.resetAt = resetAt;
  }
}

export interface GitHubRepoInspection {
  owner: string;
  repo: string;
  branch: string;
  initialSubpath?: string;
  truncated: boolean;
  tree: GitHubTreeEntry[];
  matched: FilteredGitHubFile[];
  summary: WorkspaceLoadSummary;
}

export interface DownloadGitHubFilesOptions {
  subpath?: string;
  maxFiles?: number;
  onProgress?: (current: number, total: number) => void;
  signal?: AbortSignal;
}

export interface DownloadGitHubFilesResult {
  files: FileNodeData[];
  summary: WorkspaceLoadSummary;
  displayName: string;
  resolvedTarget: GitHubRepoTarget;
}

interface CachedEntry<T> {
  cachedAt: number;
  value: T;
}

function encodePathSegments(value: string): string {
  return value
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

function readSessionCache<T>(key: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedEntry<T>;
    if (Date.now() - parsed.cachedAt > TREE_CACHE_TTL_MS) {
      window.sessionStorage.removeItem(key);
      return null;
    }
    return parsed.value;
  } catch {
    return null;
  }
}

function writeSessionCache<T>(key: string, value: T): void {
  try {
    const payload: CachedEntry<T> = { cachedAt: Date.now(), value };
    window.sessionStorage.setItem(key, JSON.stringify(payload));
  } catch {
    return;
  }
}

function parseRateLimitReset(response: Response): number | undefined {
  const header = response.headers.get('X-RateLimit-Reset');
  if (!header) return undefined;
  const seconds = Number(header);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined;
}

function isRateLimitResponse(response: Response): boolean {
  if (response.status === 429) return true;
  if (response.status === 403 && response.headers.get('X-RateLimit-Remaining') === '0') {
    return true;
  }
  return false;
}

async function fetchGitHubJson(url: string, signal?: AbortSignal): Promise<Response> {
  throwIfAborted(signal);
  try {
    return await fetch(url, {
      headers: { Accept: 'application/vnd.github+json' },
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    throw new GitHubLoadError(
      'network',
      'Unable to reach GitHub. Check your internet connection and try again.',
    );
  }
}

async function fetchDefaultBranch(
  owner: string,
  repo: string,
  signal?: AbortSignal,
): Promise<string> {
  const cacheKey = `code-canvas:gh-meta:${owner.toLowerCase()}/${repo.toLowerCase()}`;
  const cached = readSessionCache<{ defaultBranch: string }>(cacheKey);
  if (cached?.defaultBranch) {
    return cached.defaultBranch;
  }

  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const response = await fetchGitHubJson(url, signal);

  if (isRateLimitResponse(response)) {
    throw new GitHubLoadError(
      'rate_limited',
      'GitHub API rate limit reached.',
      parseRateLimitReset(response),
    );
  }

  if (response.status === 404) {
    throw new GitHubLoadError(
      'not_found',
      `Repository "${owner}/${repo}" was not found or is private.`,
    );
  }

  if (!response.ok) {
    throw new GitHubLoadError(
      'network',
      `GitHub returned status ${response.status} while loading "${owner}/${repo}".`,
    );
  }

  const data = (await response.json()) as { default_branch?: string };
  const defaultBranch = data.default_branch?.trim();
  if (!defaultBranch) {
    throw new GitHubLoadError('empty_repo', `Repository "${owner}/${repo}" appears to be empty.`);
  }

  writeSessionCache(cacheKey, { defaultBranch });
  return defaultBranch;
}

interface RawTreePayload {
  truncated?: boolean;
  tree?: GitHubTreeEntry[];
}

function toCompactBlobTree(rawTree: GitHubTreeEntry[] | undefined): GitHubTreeEntry[] {
  if (!Array.isArray(rawTree)) return [];
  return rawTree
    .filter((entry) => entry.type === 'blob')
    .map((entry) => ({
      path: entry.path,
      type: 'blob',
      size: entry.size,
    }));
}

async function verifyRepositoryExists(
  owner: string,
  repo: string,
  signal?: AbortSignal,
): Promise<void> {
  await fetchDefaultBranch(owner, repo, signal);
}

async function fetchRecursiveTree(
  owner: string,
  repo: string,
  branch: string,
  hasExplicitBranch: boolean,
  signal?: AbortSignal,
): Promise<{ tree: GitHubTreeEntry[]; truncated: boolean }> {
  const cacheKey = `code-canvas:gh-tree:${owner.toLowerCase()}/${repo.toLowerCase()}@${branch}`;
  const cached = readSessionCache<{ tree: GitHubTreeEntry[]; truncated: boolean }>(cacheKey);
  if (cached) {
    return cached;
  }

  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodePathSegments(branch)}?recursive=1`;
  const response = await fetchGitHubJson(url, signal);

  if (isRateLimitResponse(response)) {
    throw new GitHubLoadError(
      'rate_limited',
      'GitHub API rate limit reached.',
      parseRateLimitReset(response),
    );
  }

  if (response.status === 409) {
    throw new GitHubLoadError('empty_repo', `Repository "${owner}/${repo}" has no commits yet.`);
  }

  if (response.status === 404) {
    if (hasExplicitBranch) {
      await verifyRepositoryExists(owner, repo, signal);
      throw new GitHubLoadError(
        'invalid_branch',
        `Branch "${branch}" was not found in "${owner}/${repo}".`,
      );
    }
    throw new GitHubLoadError(
      'not_found',
      `Repository "${owner}/${repo}" was not found or is private.`,
    );
  }

  if (!response.ok) {
    throw new GitHubLoadError(
      'network',
      `GitHub returned status ${response.status} while reading the repository tree.`,
    );
  }

  const payload = (await response.json()) as RawTreePayload;
  const result = {
    tree: toCompactBlobTree(payload.tree),
    truncated: Boolean(payload.truncated),
  };

  writeSessionCache(cacheKey, result);
  return result;
}

export async function inspectGitHubRepository(
  target: GitHubRepoTarget,
  options: { signal?: AbortSignal } = {},
): Promise<GitHubRepoInspection> {
  throwIfAborted(options.signal);

  const hasExplicitBranch = Boolean(target.branch);
  let branch = target.branch ?? (await fetchDefaultBranch(target.owner, target.repo, options.signal));
  let normalizedSubpath = normalizeGitHubSubpath(target.subpath);

  let treeResult: { tree: GitHubTreeEntry[]; truncated: boolean } | null = null;
  const maxSlashRetries = 3;

  for (let attempt = 0; attempt <= maxSlashRetries; attempt++) {
    try {
      treeResult = await fetchRecursiveTree(
        target.owner,
        target.repo,
        branch,
        hasExplicitBranch,
        options.signal,
      );
      break;
    } catch (caughtError) {
      const canFoldSubpath =
        caughtError instanceof GitHubLoadError &&
        caughtError.code === 'invalid_branch' &&
        Boolean(normalizedSubpath) &&
        attempt < maxSlashRetries;

      if (!canFoldSubpath) {
        throw caughtError;
      }

      const segments = normalizedSubpath!.split('/');
      branch = `${branch}/${segments[0]}`;
      normalizedSubpath = segments.length > 1 ? segments.slice(1).join('/') : undefined;
    }
  }

  const { tree, truncated } = treeResult!;
  const { matched, summary } = filterGitHubTree(tree, normalizedSubpath);

  return {
    owner: target.owner,
    repo: target.repo,
    branch,
    initialSubpath: normalizedSubpath,
    truncated,
    tree,
    matched,
    summary,
  };
}

export async function downloadGitHubFiles(
  inspection: GitHubRepoInspection,
  options: DownloadGitHubFilesOptions = {},
): Promise<DownloadGitHubFilesResult> {
  throwIfAborted(options.signal);

  const normalizedSubpath = normalizeGitHubSubpath(options.subpath);
  const { matched, summary } = filterGitHubTree(inspection.tree, normalizedSubpath);
  const slice =
    options.maxFiles !== undefined && matched.length > options.maxFiles
      ? matched.slice(0, options.maxFiles)
      : matched;

  const files: FileNodeData[] = [];
  let completed = 0;
  options.onProgress?.(0, slice.length);

  await runWithConcurrency(
    slice,
    READ_CONCURRENCY,
    async (entry) => {
      throwIfAborted(options.signal);
      const rawUrl = `${GITHUB_RAW_BASE}/${encodeURIComponent(inspection.owner)}/${encodeURIComponent(inspection.repo)}/${encodePathSegments(inspection.branch)}/${encodePathSegments(entry.repoPath)}`;
      try {
        const response = await fetch(rawUrl, { signal: options.signal });
        throwIfAborted(options.signal);
        if (!response.ok) {
          summary.readErrors += 1;
        } else {
          const content = await response.text();
          throwIfAborted(options.signal);
          if (new Blob([content]).size > MAX_FILE_SIZE_BYTES) {
            summary.skippedLarge += 1;
          } else {
            const dotIndex = entry.name.lastIndexOf('.');
            const extension = dotIndex >= 0 ? entry.name.slice(dotIndex) : '';
            files.push({
              name: entry.name,
              path: entry.workspacePath,
              content,
              language: getLanguageForExtension(extension),
            });
          }
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          throw error;
        }
        summary.readErrors += 1;
      }

      completed += 1;
      options.onProgress?.(completed, slice.length);
    },
    options.signal,
  );

  if (slice.length > 0 && files.length === 0 && summary.readErrors === slice.length) {
    throw new GitHubLoadError(
      'network',
      'Could not download files from raw.githubusercontent.com. Check your connection or network restrictions.',
    );
  }

  files.sort((left, right) => left.path.localeCompare(right.path));

  const resolvedTarget: GitHubRepoTarget = {
    owner: inspection.owner,
    repo: inspection.repo,
    branch: inspection.branch,
    subpath: normalizedSubpath,
  };

  return {
    files,
    summary,
    displayName: formatGitHubDisplayName(resolvedTarget),
    resolvedTarget,
  };
}
