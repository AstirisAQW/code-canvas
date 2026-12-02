export interface GitHubRepoTarget {
  owner: string;
  repo: string;
  branch?: string;
  subpath?: string;
}

const OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;

function safeDecodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

export function normalizeGitHubSubpath(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!cleaned) return undefined;

  const segments = cleaned.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some((segment) => segment === '.' || segment === '..')) {
    return undefined;
  }

  return segments.join('/');
}

function isValidOwnerAndRepo(owner: string, repo: string): boolean {
  if (!OWNER_PATTERN.test(owner)) return false;
  if (!REPO_PATTERN.test(repo)) return false;
  if (repo === '.' || repo === '..') return false;
  return true;
}

/**
 * Parses a GitHub shorthand (`owner/repo`) or full URL (`https://github.com/owner/repo`,
 * optional `.git`, optional `/tree/<branch>/<subpath>` or `/blob/<branch>/<file>`) into
 * a normalized target. Explicit `overrides` take precedence over URL-derived branch/subpath.
 */
export function parseGitHubRepoInput(
  rawInput: string,
  overrides?: { branch?: string; subpath?: string },
): GitHubRepoTarget | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  let owner: string;
  let repo: string;
  let urlBranch: string | undefined;
  let urlSubpath: string | undefined;

  const looksLikeUrl =
    /^https?:\/\//i.test(trimmed) ||
    /^(?:www\.)?github\.com\//i.test(trimmed);

  if (looksLikeUrl) {
    let parsedUrl: URL;
    try {
      const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      parsedUrl = new URL(withScheme);
    } catch {
      return null;
    }

    const hostname = parsedUrl.hostname.toLowerCase();
    if (hostname !== 'github.com' && hostname !== 'www.github.com') {
      return null;
    }

    const segments = parsedUrl.pathname.split('/').filter(Boolean);
    if (segments.length < 2) return null;

    owner = safeDecodeSegment(segments[0]);
    repo = safeDecodeSegment(segments[1]).replace(/\.git$/i, '');

    const mode = segments[2]?.toLowerCase();
    if ((mode === 'tree' || mode === 'blob') && segments[3]) {
      urlBranch = safeDecodeSegment(segments[3]);
      const rest = segments.slice(4).map(safeDecodeSegment);
      const pathSegments = mode === 'blob' ? rest.slice(0, -1) : rest;
      if (pathSegments.length > 0) {
        urlSubpath = pathSegments.join('/');
      }
    }
  } else {
    const cleaned = trimmed.replace(/^\/+|\/+$/g, '');
    const segments = cleaned.split('/').filter(Boolean);
    if (segments.length !== 2) return null;

    owner = segments[0];
    repo = segments[1].replace(/\.git$/i, '');
  }

  if (!isValidOwnerAndRepo(owner, repo)) {
    return null;
  }

  const branch = overrides?.branch?.trim() || urlBranch || undefined;
  const subpath =
    overrides?.subpath !== undefined && overrides.subpath.trim().length > 0
      ? normalizeGitHubSubpath(overrides.subpath)
      : normalizeGitHubSubpath(urlSubpath);

  return { owner, repo, branch, subpath };
}

/**
 * Parses shareable query parameters such as `?repo=owner/repo&branch=main&path=src`.
 */
export function parseGitHubQueryParams(search: string): GitHubRepoTarget | null {
  const params = new URLSearchParams(search);
  const repoParam = params.get('repo')?.trim();
  if (!repoParam) return null;

  const branchParam = params.get('branch')?.trim() || undefined;
  const pathParam = params.get('path')?.trim() || undefined;
  return parseGitHubRepoInput(repoParam, { branch: branchParam, subpath: pathParam });
}

/**
 * Formats a clean, human-readable query string (`?repo=owner/repo&branch=...&path=...`)
 * preserving `/` in `repo` and `path` so copied URLs remain readable.
 */
export function buildGitHubQueryString(target: GitHubRepoTarget): string {
  const encodePath = (value: string) =>
    value
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/');

  const parts = [`repo=${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}`];
  if (target.branch) {
    parts.push(`branch=${encodeURIComponent(target.branch)}`);
  }
  const normalizedSubpath = normalizeGitHubSubpath(target.subpath);
  if (normalizedSubpath) {
    parts.push(`path=${encodePath(normalizedSubpath)}`);
  }
  return `?${parts.join('&')}`;
}

export function formatGitHubDisplayName(target: GitHubRepoTarget): string {
  const normalizedSubpath = normalizeGitHubSubpath(target.subpath);
  return normalizedSubpath
    ? `${target.owner}/${target.repo}/${normalizedSubpath}`
    : `${target.owner}/${target.repo}`;
}
