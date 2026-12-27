import type { AliasConfigs, FileNodeData, WorkspaceLoadSummary } from '../domain/types';
import {
  getLanguageForExtension,
  isAliasConfigFile,
  isAllowedFile,
  isSkippedFolder,
  MAX_FILE_SIZE_BYTES,
  READ_CONCURRENCY,
} from '../domain/workspace/filePolicy';
import { isAbortError, runWithConcurrency, throwIfAborted } from './concurrency';

export interface ReadDirectoryOptions {
  onProgress?: (current: number, total: number) => void;
  signal?: AbortSignal;
}

export interface ReadWorkspaceResult {
  files: FileNodeData[];
  summary: WorkspaceLoadSummary;
  aliasConfigs: AliasConfigs;
}

interface PendingFile {
  name: string;
  path: string;
  getFile: () => File | Promise<File>;
}

function emptySummary(): WorkspaceLoadSummary {
  return { skippedLarge: 0, skippedUnsupported: 0, readErrors: 0 };
}

async function collectFileEntries(
  dirHandle: FileSystemDirectoryHandle,
  path: string,
  summary: WorkspaceLoadSummary,
  configs: PendingFile[],
  signal?: AbortSignal,
): Promise<PendingFile[]> {
  throwIfAborted(signal);
  const entries: PendingFile[] = [];

  for await (const entry of dirHandle.values()) {
    throwIfAborted(signal);
    const entryPath = `${path}/${entry.name}`;

    if (entry.kind === 'file') {
      const handle = entry as FileSystemFileHandle;
      const file = { name: entry.name, path: entryPath, getFile: () => handle.getFile() };
      if (isAliasConfigFile(entry.name)) configs.push(file);
      if (isAllowedFile(entry.name)) {
        entries.push(file);
      } else {
        summary.skippedUnsupported += 1;
      }
      continue;
    }

    if (entry.kind === 'directory' && !isSkippedFolder(entry.name)) {
      try {
        const handle = entry as FileSystemDirectoryHandle;
        entries.push(...(await collectFileEntries(handle, entryPath, summary, configs, signal)));
      } catch (error) {
        if (isAbortError(error)) throw error;
        summary.readErrors += 1;
      }
    }
  }

  return entries;
}

/** Without a config the map only has fewer lines, so a config that fails to load is ignored. */
async function readAliasConfigs(
  pending: PendingFile[],
  signal?: AbortSignal,
): Promise<AliasConfigs> {
  const configs: AliasConfigs = { root: '', files: [] };
  await runWithConcurrency(
    pending,
    READ_CONCURRENCY,
    async ({ path, getFile }) => {
      try {
        const file = await getFile();
        if (file.size <= MAX_FILE_SIZE_BYTES) {
          configs.files.push({ path, content: await file.text() });
        }
      } catch (error) {
        if (isAbortError(error)) throw error;
      }
      throwIfAborted(signal);
    },
    signal,
  );
  configs.files.sort((left, right) => left.path.localeCompare(right.path));
  return configs;
}

async function readPendingFiles(
  pending: PendingFile[],
  summary: WorkspaceLoadSummary,
  { onProgress, signal }: ReadDirectoryOptions,
): Promise<FileNodeData[]> {
  const files: FileNodeData[] = [];
  let completed = 0;

  await runWithConcurrency(
    pending,
    READ_CONCURRENCY,
    async ({ name, path, getFile }) => {
      try {
        const file = await getFile();
        throwIfAborted(signal);
        if (file.size > MAX_FILE_SIZE_BYTES) {
          summary.skippedLarge += 1;
        } else {
          const content = await file.text();
          throwIfAborted(signal);
          const language = getLanguageForExtension(name.slice(name.lastIndexOf('.')));
          files.push({ name, path, content, language });
        }
      } catch (error) {
        if (isAbortError(error)) throw error;
        summary.readErrors += 1;
      }

      completed += 1;
      onProgress?.(completed, pending.length);
    },
    signal,
  );

  // Reads finish in any order; sorting keeps the map the same on every load.
  return files.sort((left, right) => left.path.localeCompare(right.path));
}

export async function readDirectory(
  dirHandle: FileSystemDirectoryHandle,
  options: ReadDirectoryOptions = {},
): Promise<ReadWorkspaceResult> {
  const summary = emptySummary();
  const configs: PendingFile[] = [];
  const pending = await collectFileEntries(dirHandle, '', summary, configs, options.signal);
  const files = await readPendingFiles(pending, summary, options);
  return { files, summary, aliasConfigs: await readAliasConfigs(configs, options.signal) };
}

export async function readFileList(
  fileList: FileList,
  options: ReadDirectoryOptions = {},
): Promise<ReadWorkspaceResult & { directoryName: string }> {
  throwIfAborted(options.signal);
  const summary = emptySummary();
  const rawFiles = Array.from(fileList);
  const firstRel = rawFiles[0]?.webkitRelativePath ?? '';
  const directoryName = firstRel.includes('/') ? firstRel.split('/')[0] : 'Selected Folder';
  const pending: PendingFile[] = [];
  const configs: PendingFile[] = [];

  for (const file of rawFiles) {
    const segments = (file.webkitRelativePath || file.name).split('/').filter(Boolean);
    if (segments.slice(1, -1).some(isSkippedFolder)) continue;

    const path = segments.length > 1 ? `/${segments.slice(1).join('/')}` : `/${file.name}`;
    if (isAliasConfigFile(file.name)) {
      configs.push({ name: file.name, path, getFile: () => file });
    }
    if (!isAllowedFile(file.name)) {
      summary.skippedUnsupported += 1;
      continue;
    }

    pending.push({ name: file.name, path, getFile: () => file });
  }

  const files = await readPendingFiles(pending, summary, options);
  const aliasConfigs = await readAliasConfigs(configs, options.signal);
  return { directoryName, files, summary, aliasConfigs };
}
