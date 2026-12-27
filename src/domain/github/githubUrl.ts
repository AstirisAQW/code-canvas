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

export function normalizeGitHubBranch(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return undefined;
  return normalizeGitHubSubpath(trimmed);
}

function isValidOwnerAndRepo(owner: string, repo: string): boolean {
  if (!OWNER_PATTERN.test(owner)) return false;
  if (!REPO_PATTERN.test(repo)) return false;
  if (repo === '.' || repo === '..') return false;
  return true;
}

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
    if ((mode === 'tree' || mode === 'blob' || mode === 'commit') && segments[3]) {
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

  const rawBranch =
    overrides?.branch !== undefined ? overrides.branch.trim() || undefined : urlBranch;
  if (rawBranch && !normalizeGitHubBranch(rawBranch)) {
    return null;
  }
  const branch = normalizeGitHubBranch(rawBranch);
  const subpath =
    overrides?.subpath !== undefined
      ? normalizeGitHubSubpath(overrides.subpath)
      : normalizeGitHubSubpath(urlSubpath);

  return { owner, repo, branch, subpath };
}

/** Names the first form field with text that cannot be used, or returns null. */
export function findInvalidGitHubField(
  repo: string,
  branch: string,
  subpath: string,
): 'repo' | 'branch' | 'subpath' | null {
  if (!parseGitHubRepoInput(repo, { branch: '', subpath: '' })) return 'repo';
  if (branch.trim() && !normalizeGitHubBranch(branch)) return 'branch';
  // A single slash means the top folder.
  if (!/^[\s/\\]*$/.test(subpath) && !normalizeGitHubSubpath(subpath)) return 'subpath';
  return null;
}

export function parseGitHubQueryParams(search: string): GitHubRepoTarget | null {
  const params = new URLSearchParams(search);
  const repoParam = params.get('repo')?.trim();
  if (!repoParam) return null;

  if (findInvalidGitHubField(repoParam, params.get('branch') ?? '', params.get('path') ?? '')) {
    return null;
  }
  const branchParam = params.get('branch')?.trim() || undefined;
  const pathParam = params.get('path')?.trim() || undefined;
  return parseGitHubRepoInput(repoParam, { branch: branchParam, subpath: pathParam });
}

export function encodePathSegments(value: string): string {
  return value.split('/').map(encodeURIComponent).join('/');
}

export function buildGitHubQueryString(target: GitHubRepoTarget): string {
  const parts = [`repo=${encodeURIComponent(target.owner)}/${encodeURIComponent(target.repo)}`];
  if (target.branch) {
    parts.push(`branch=${encodeURIComponent(target.branch)}`);
  }
  const normalizedSubpath = normalizeGitHubSubpath(target.subpath);
  if (normalizedSubpath) {
    parts.push(`path=${encodePathSegments(normalizedSubpath)}`);
  }
  return `?${parts.join('&')}`;
}

export function formatGitHubDisplayName(target: GitHubRepoTarget): string {
  const normalizedSubpath = normalizeGitHubSubpath(target.subpath);
  return normalizedSubpath
    ? `${target.owner}/${target.repo}/${normalizedSubpath}`
    : `${target.owner}/${target.repo}`;
}
