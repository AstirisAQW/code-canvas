import {
  filterGitHubTree,
  findAliasConfigPaths,
  type FilteredGitHubFile,
  type GitHubTreeEntry,
} from '../domain/github/githubTreeFilter';
import {
  encodePathSegments,
  formatGitHubDisplayName,
  normalizeGitHubSubpath,
  type GitHubRepoTarget,
} from '../domain/github/githubUrl';
import { getExtendedConfigPaths } from '../domain/graph/pathAliases';
import type { AliasConfigs, FileNodeData, WorkspaceLoadSummary } from '../domain/types';
import {
  getLanguageForExtension,
  MAX_FILE_SIZE_BYTES,
  READ_CONCURRENCY,
} from '../domain/workspace/filePolicy';
import { isAbortError, runWithConcurrency, throwIfAborted } from './concurrency';

const GITHUB_API_BASE = 'https://api.github.com';
const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com';
const TREE_CACHE_TTL_MS = 5 * 60 * 1000;

export type GitHubErrorCode =
  | 'not_found'
  | 'rate_limited'
  | 'invalid_branch'
  | 'invalid_folder'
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
  /** GitHub cut off the file list of the repository. */
  truncated: boolean;
  /** Folders whose own list was complete, although the repository list was cut off. */
  completeFolders?: string[];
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
  aliasConfigs: AliasConfigs;
  displayName: string;
  resolvedTarget: GitHubRepoTarget;
}

interface CachedEntry<T> {
  cachedAt: number;
  value: T;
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
  let response: Response;
  try {
    response = await fetch(url, {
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

  if (isRateLimitResponse(response)) {
    throw new GitHubLoadError(
      'rate_limited',
      'GitHub API rate limit reached.',
      parseRateLimitReset(response),
    );
  }

  return response;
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

  if (response.status === 409) {
    throw new GitHubLoadError('empty_repo', `Repository "${owner}/${repo}" has no commits yet.`);
  }

  if (response.status === 404) {
    if (hasExplicitBranch) {
      // Throws `not_found` when the repository itself is missing.
      await fetchDefaultBranch(owner, repo, signal);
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

export function isFolderListComplete(
  { truncated, completeFolders = [] }: GitHubRepoInspection,
  subpath?: string,
): boolean {
  if (!truncated) return true;
  const folder = normalizeGitHubSubpath(subpath);
  return (
    folder !== undefined &&
    completeFolders.some((complete) => folder === complete || folder.startsWith(`${complete}/`))
  );
}

/** Returns null when the folder does not exist. */
async function fetchFolderTree(
  { owner, repo, branch }: GitHubRepoInspection,
  folder: string,
  recursive: boolean,
  signal?: AbortSignal,
): Promise<{ entries: GitHubTreeEntry[]; truncated: boolean } | null> {
  const ref = encodePathSegments(branch) + (folder && `:${encodePathSegments(folder)}`);
  const url = `${GITHUB_API_BASE}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${ref}${recursive ? '?recursive=1' : ''}`;
  const response = await fetchGitHubJson(url, signal);
  if (response.status === 404 || response.status === 422) return null;
  if (!response.ok) {
    throw new GitHubLoadError(
      'network',
      `GitHub returned status ${response.status} while reading the folder "${folder || '/'}".`,
    );
  }
  const { tree = [], truncated } = (await response.json()) as RawTreePayload;
  return {
    entries: tree.map(({ path, type, size }) => ({
      path: folder ? `${folder}/${path}` : path,
      type,
      size,
    })),
    truncated: Boolean(truncated),
  };
}

/**
 * Reads one folder again when the repository list was cut off.
 * If the list of the folder is cut off too, its direct children are still added.
 */
export async function inspectGitHubFolder(
  inspection: GitHubRepoInspection,
  subpath?: string,
  options: { signal?: AbortSignal } = {},
): Promise<GitHubRepoInspection> {
  const folder = normalizeGitHubSubpath(subpath);
  let { tree, completeFolders = [] } = inspection;

  if (!isFolderListComplete(inspection, folder)) {
    const addEntries = (entries: GitHubTreeEntry[]) => {
      tree = [...new Map([...tree, ...entries].map((entry) => [entry.path, entry])).values()];
    };
    const list = folder ? await fetchFolderTree(inspection, folder, true, options.signal) : null;
    if (list) addEntries(list.entries.filter((entry) => entry.type === 'blob'));
    if (folder && list && !list.truncated) {
      completeFolders = [...completeFolders, folder];
    } else if (!folder || list) {
      const children = await fetchFolderTree(inspection, folder ?? '', false, options.signal);
      if (children) addEntries(children.entries);
    }
  }

  const { matched, summary } = filterGitHubTree(tree, folder);
  return { ...inspection, initialSubpath: folder, tree, completeFolders, matched, summary };
}

function assertFolderExists({ owner, repo, tree, initialSubpath }: GitHubRepoInspection): void {
  if (!initialSubpath || tree.some(({ path }) => path.startsWith(`${initialSubpath}/`))) return;
  throw new GitHubLoadError(
    'invalid_folder',
    `Folder "${initialSubpath}" was not found in "${owner}/${repo}".`,
  );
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
  let inspection: GitHubRepoInspection = {
    owner: target.owner,
    repo: target.repo,
    branch,
    initialSubpath: normalizedSubpath,
    truncated,
    tree,
    matched,
    summary,
  };
  if (truncated) {
    // The folders above the opened one can hold alias configs, and the picker shows the top level.
    inspection = await inspectGitHubFolder(inspection, undefined, options);
    if (normalizedSubpath) {
      inspection = await inspectGitHubFolder(inspection, normalizedSubpath, options);
    }
  }
  assertFolderExists(inspection);
  return inspection;
}

function getRawUrl({ owner, repo, branch }: GitHubRepoInspection, repoPath: string): string {
  return `${GITHUB_RAW_BASE}/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodePathSegments(branch)}/${encodePathSegments(repoPath)}`;
}

/** Without a config the map only has fewer lines, so a config that fails to load is ignored. */
async function downloadAliasConfigs(
  inspection: GitHubRepoInspection,
  files: FilteredGitHubFile[],
  signal?: AbortSignal,
): Promise<AliasConfigs['files']> {
  const repoPaths = new Set(inspection.tree.map((entry) => entry.path));
  const requested = new Set(findAliasConfigPaths(inspection.tree, files));
  const configs: AliasConfigs['files'] = [];

  async function download(repoPath: string): Promise<void> {
    try {
      const response = await fetch(getRawUrl(inspection, repoPath), { signal });
      if (!response.ok) return;
      const config = { path: `/${repoPath}`, content: await response.text() };
      configs.push(config);
      for (const candidates of getExtendedConfigPaths(config.path, config.content)) {
        const parent = candidates.map((path) => path.slice(1)).find((path) => repoPaths.has(path));
        if (!parent || requested.has(parent)) continue;
        requested.add(parent);
        await download(parent);
      }
    } catch (error) {
      if (isAbortError(error)) throw error;
    }
  }

  await runWithConcurrency([...requested], READ_CONCURRENCY, download, signal);
  throwIfAborted(signal);
  return configs.sort((left, right) => left.path.localeCompare(right.path));
}

export async function downloadGitHubFiles(
  inspection: GitHubRepoInspection,
  options: DownloadGitHubFilesOptions = {},
): Promise<DownloadGitHubFilesResult> {
  throwIfAborted(options.signal);

  const normalizedSubpath = normalizeGitHubSubpath(options.subpath);
  const { matched, summary } = filterGitHubTree(inspection.tree, normalizedSubpath);
  if (!isFolderListComplete(inspection, normalizedSubpath)) summary.listIncomplete = true;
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
      try {
        const response = await fetch(getRawUrl(inspection, entry.repoPath), {
          signal: options.signal,
        });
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
        if (isAbortError(error)) throw error;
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

  const aliasConfigs = {
    root: normalizedSubpath ? `/${normalizedSubpath}` : '',
    files: await downloadAliasConfigs(inspection, slice, options.signal),
  };

  return {
    files,
    summary,
    aliasConfigs,
    displayName: formatGitHubDisplayName(resolvedTarget),
    resolvedTarget,
  };
}
