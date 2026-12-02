import type { FileNodeData, WorkspaceLoadSummary } from '../domain/types';
import {
  getLanguageForExtension,
  isAllowedFile,
  MAX_FILE_SIZE_BYTES,
  READ_CONCURRENCY,
  SKIP_DIRS,
} from '../domain/workspace/filePolicy';

export interface ReadDirectoryOptions {
  onProgress?: (current: number, total: number) => void;
  signal?: AbortSignal;
}

export interface ReadWorkspaceResult {
  files: FileNodeData[];
  summary: WorkspaceLoadSummary;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Loading cancelled by user.', 'AbortError');
  }
}

async function collectFileEntries(
  dirHandle: FileSystemDirectoryHandle,
  path = '',
  stats = { skippedUnsupported: 0 },
  signal?: AbortSignal,
): Promise<Array<{ handle: FileSystemFileHandle; path: string; name: string }>> {
  throwIfAborted(signal);
  const entries: Array<{ handle: FileSystemFileHandle; path: string; name: string }> = [];

  for await (const entry of dirHandle.values()) {
    throwIfAborted(signal);
    if (entry.kind === 'file') {
      if (isAllowedFile(entry.name)) {
        entries.push({
          handle: entry as FileSystemFileHandle,
          path: `${path}/${entry.name}`,
          name: entry.name,
        });
      } else {
        stats.skippedUnsupported += 1;
      }
      continue;
    }

    if (entry.kind === 'directory' && !SKIP_DIRS.has(entry.name)) {
      const nestedEntries = await collectFileEntries(
        entry as FileSystemDirectoryHandle,
        `${path}/${entry.name}`,
        stats,
        signal,
      );
      entries.push(...nestedEntries);
    }
  }

  return entries;
}

async function readFileEntry(
  entry: {
    handle: FileSystemFileHandle;
    path: string;
    name: string;
  },
  summary: WorkspaceLoadSummary,
  signal?: AbortSignal,
): Promise<FileNodeData | null> {
  throwIfAborted(signal);
  try {
    const file = await entry.handle.getFile();
    throwIfAborted(signal);
    if (file.size > MAX_FILE_SIZE_BYTES) {
      summary.skippedLarge += 1;
      return null;
    }

    const content = await file.text();
    throwIfAborted(signal);
    const extension = entry.name.slice(entry.name.lastIndexOf('.'));

    return {
      name: entry.name,
      path: entry.path,
      content,
      language: getLanguageForExtension(extension),
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    summary.readErrors += 1;
    return null;
  }
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
  signal?: AbortSignal,
): Promise<void> {
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      throwIfAborted(signal);
      const currentIndex = nextIndex;
      nextIndex += 1;
      await worker(items[currentIndex], currentIndex);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => runWorker());
  await Promise.all(workers);
}

export async function readDirectory(
  dirHandle: FileSystemDirectoryHandle,
  options: ReadDirectoryOptions = {},
): Promise<ReadWorkspaceResult> {
  const summary: WorkspaceLoadSummary = {
    skippedLarge: 0,
    skippedUnsupported: 0,
    readErrors: 0,
  };
  const fileEntries = await collectFileEntries(dirHandle, '', summary, options.signal);
  const files: FileNodeData[] = [];
  let completed = 0;

  await runWithConcurrency(
    fileEntries,
    READ_CONCURRENCY,
    async (entry) => {
      const file = await readFileEntry(entry, summary, options.signal);
      if (file) {
        files.push(file);
      }
      completed += 1;
      options.onProgress?.(completed, fileEntries.length);
    },
    options.signal,
  );

  return { files, summary };
}

/**
 * Fallback directory reader for browsers without `window.showDirectoryPicker`
 * (Firefox, Safari), reading files supplied by `<input type="file" webkitdirectory>`.
 */
export async function readFileList(
  fileList: FileList,
  options: ReadDirectoryOptions = {},
): Promise<{ directoryName: string; files: FileNodeData[]; summary: WorkspaceLoadSummary }> {
  throwIfAborted(options.signal);
  const summary: WorkspaceLoadSummary = {
    skippedLarge: 0,
    skippedUnsupported: 0,
    readErrors: 0,
  };

  const rawFiles = Array.from(fileList);
  const firstRel = rawFiles[0]?.webkitRelativePath ?? '';
  const directoryName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Selected Folder';

  const eligible: Array<{ file: File; path: string; name: string }> = [];

  for (const file of rawFiles) {
    throwIfAborted(options.signal);
    const relPath = file.webkitRelativePath || file.name;
    const segments = relPath.split('/').filter(Boolean);
    const dirSegments = segments.slice(1, -1);

    if (dirSegments.some((segment) => SKIP_DIRS.has(segment))) {
      continue;
    }

    if (!isAllowedFile(file.name)) {
      summary.skippedUnsupported += 1;
      continue;
    }

    const normalizedPath = segments.length > 1 ? `/${segments.slice(1).join('/')}` : `/${file.name}`;
    eligible.push({ file, path: normalizedPath, name: file.name });
  }

  const files: FileNodeData[] = [];
  let completed = 0;

  await runWithConcurrency(
    eligible,
    READ_CONCURRENCY,
    async (item) => {
      throwIfAborted(options.signal);
      try {
        if (item.file.size > MAX_FILE_SIZE_BYTES) {
          summary.skippedLarge += 1;
        } else {
          const content = await item.file.text();
          throwIfAborted(options.signal);
          const extension = item.name.slice(item.name.lastIndexOf('.'));
          files.push({
            name: item.name,
            path: item.path,
            content,
            language: getLanguageForExtension(extension),
          });
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          throw error;
        }
        summary.readErrors += 1;
      }

      completed += 1;
      options.onProgress?.(completed, eligible.length);
    },
    options.signal,
  );

  return { directoryName, files, summary };
}
