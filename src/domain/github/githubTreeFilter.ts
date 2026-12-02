import type { WorkspaceLoadSummary } from '../types';
import { isAllowedFile, MAX_FILE_SIZE_BYTES, SKIP_DIRS } from '../workspace/filePolicy';
import { normalizeGitHubSubpath } from './githubUrl';

export const LARGE_REPO_THRESHOLD = 150;

export interface GitHubTreeEntry {
  path: string;
  type: 'blob' | 'tree' | string;
  size?: number;
}

export interface FilteredGitHubFile {
  /** Exact path inside the GitHub repository (no leading slash). */
  repoPath: string;
  /** Workspace-normalized path relative to the selected root (leading slash). */
  workspacePath: string;
  name: string;
  size: number;
}

export interface SubfolderSummary {
  name: string;
  subpath: string;
  fileCount: number;
}

export function filterGitHubTree(
  entries: GitHubTreeEntry[],
  subpath?: string,
): {
  matched: FilteredGitHubFile[];
  summary: WorkspaceLoadSummary;
} {
  const normalizedSubpath = normalizeGitHubSubpath(subpath);
  const prefix = normalizedSubpath ? `${normalizedSubpath}/` : '';
  const matched: FilteredGitHubFile[] = [];
  const summary: WorkspaceLoadSummary = {
    skippedLarge: 0,
    skippedUnsupported: 0,
    readErrors: 0,
  };

  for (const entry of entries) {
    if (entry.type !== 'blob') continue;
    if (prefix && !entry.path.startsWith(prefix)) continue;

    const relativePath = prefix ? entry.path.slice(prefix.length) : entry.path;
    const segments = relativePath.split('/').filter(Boolean);
    if (segments.length === 0) continue;

    const dirSegments = segments.slice(0, -1);
    if (dirSegments.some((segment) => SKIP_DIRS.has(segment))) {
      continue;
    }

    const name = segments[segments.length - 1];
    if (!isAllowedFile(name)) {
      summary.skippedUnsupported += 1;
      continue;
    }

    const size = entry.size ?? 0;
    if (size > MAX_FILE_SIZE_BYTES) {
      summary.skippedLarge += 1;
      continue;
    }

    matched.push({
      repoPath: entry.path,
      workspacePath: `/${segments.join('/')}`,
      name,
      size,
    });
  }

  matched.sort((left, right) => left.workspacePath.localeCompare(right.workspacePath));
  return { matched, summary };
}

/**
 * Aggregates supported file counts per immediate child directory under `currentSubpath`
 * so users can drill into large monorepos in memory without extra GitHub API calls.
 */
export function summarizeSubfolders(
  entries: GitHubTreeEntry[],
  currentSubpath?: string,
): {
  totalFiles: number;
  rootFileCount: number;
  folders: SubfolderSummary[];
} {
  const normalizedSubpath = normalizeGitHubSubpath(currentSubpath);
  const { matched } = filterGitHubTree(entries, normalizedSubpath);

  let rootFileCount = 0;
  const counts = new Map<string, number>();

  for (const file of matched) {
    const segments = file.workspacePath.split('/').filter(Boolean);
    if (segments.length <= 1) {
      rootFileCount += 1;
      continue;
    }

    const childDir = segments[0];
    counts.set(childDir, (counts.get(childDir) ?? 0) + 1);
  }

  const folders: SubfolderSummary[] = Array.from(counts.entries())
    .map(([name, fileCount]) => ({
      name,
      subpath: normalizedSubpath ? `${normalizedSubpath}/${name}` : name,
      fileCount,
    }))
    .sort((left, right) => {
      if (right.fileCount !== left.fileCount) return right.fileCount - left.fileCount;
      return left.name.localeCompare(right.name);
    });

  return {
    totalFiles: matched.length,
    rootFileCount,
    folders,
  };
}
