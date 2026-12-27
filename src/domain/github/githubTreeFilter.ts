import type { WorkspaceLoadSummary } from '../types';
import {
  isAliasConfigFile,
  isAllowedFile,
  isSkippedFolder,
  MAX_FILE_SIZE_BYTES,
} from '../workspace/filePolicy';
import { normalizeGitHubSubpath } from './githubUrl';

export const LARGE_REPO_THRESHOLD = 150;

export interface GitHubTreeEntry {
  path: string;
  type: 'blob' | 'tree' | string;
  size?: number;
}

export interface FilteredGitHubFile {
  repoPath: string;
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
    if (dirSegments.some(isSkippedFolder)) {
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

/** Finds the alias configs in the folders of these files and in every folder above them. */
export function findAliasConfigPaths(
  entries: GitHubTreeEntry[],
  files: FilteredGitHubFile[],
): string[] {
  const folders = new Set(['']);
  for (const { repoPath } of files) {
    let folder = repoPath;
    while (folder.includes('/')) {
      folder = folder.slice(0, folder.lastIndexOf('/'));
      folders.add(folder);
    }
  }
  return entries
    .filter(({ path, type, size = 0 }) => {
      const nameStart = path.lastIndexOf('/') + 1;
      return (
        type === 'blob' &&
        size <= MAX_FILE_SIZE_BYTES &&
        isAliasConfigFile(path.slice(nameStart)) &&
        folders.has(path.slice(0, Math.max(0, nameStart - 1)))
      );
    })
    .map((entry) => entry.path);
}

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

  // After a cut-off list, folders are also listed by name because their files can be missing.
  const prefix = normalizedSubpath ? `${normalizedSubpath}/` : '';
  for (const { type, path } of entries) {
    if (type !== 'tree' || !path.startsWith(prefix)) continue;
    const name = path.slice(prefix.length);
    if (name && !name.includes('/') && !isSkippedFolder(name) && !counts.has(name)) counts.set(name, 0);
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
