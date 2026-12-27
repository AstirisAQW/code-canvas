import { describe, expect, it } from 'vitest';
import { MAX_FILE_SIZE_BYTES } from '../domain/workspace/filePolicy';
import { readDirectory, readFileList } from './fileSystem';

function makeMockFile(relativePath: string, content: string, sizeOverride?: number): File {
  const name = relativePath.split('/').pop() ?? relativePath;
  const file = new File([content], name);
  Object.defineProperty(file, 'webkitRelativePath', { value: relativePath });
  if (sizeOverride !== undefined) {
    Object.defineProperty(file, 'size', { value: sizeOverride });
  }
  return file;
}

function toFileList(files: File[]): FileList {
  const list = {
    length: files.length,
    item: (index: number) => files[index] ?? null,
    [Symbol.iterator]: function* () {
      yield* files;
    },
  } as Record<string | number | symbol, unknown>;

  files.forEach((file, index) => {
    list[index] = file;
  });

  return list as unknown as FileList;
}

describe('fileSystem readFileList', () => {
  it('filters skipped directories, excluded configs, and oversized files while reading sources', async () => {
    const fileList = toFileList([
      makeMockFile('my-app/package.json', '{}'),
      makeMockFile('my-app/node_modules/pkg/index.js', 'module.exports = {}'),
      makeMockFile('my-app/.github/agents/guide.md', '# Guide'),
      makeMockFile('my-app/src/huge.ts', 'x', MAX_FILE_SIZE_BYTES + 1),
      makeMockFile('my-app/src/App.tsx', 'export default function App() { return null; }'),
      makeMockFile('my-app/src/logo.png', 'png'),
    ]);

    const progressCalls: Array<[number, number]> = [];
    const result = await readFileList(fileList, {
      onProgress: (current, total) => progressCalls.push([current, total]),
    });

    expect(result.directoryName).toBe('my-app');
    expect(result.files).toEqual([
      {
        name: 'App.tsx',
        path: '/src/App.tsx',
        content: 'export default function App() { return null; }',
        language: 'tsx',
      },
    ]);
    expect(result.summary).toEqual({
      skippedLarge: 1,
      skippedUnsupported: 2,
      readErrors: 0,
    });
    expect(progressCalls).toHaveLength(2);
  });

  it('reads alias configs without showing them', async () => {
    const result = await readFileList(
      toFileList([
        makeMockFile('my-app/tsconfig.json', '{"a":1}'),
        makeMockFile('my-app/web/tsconfig.app.json', '{"b":1}'),
        makeMockFile('my-app/node_modules/pkg/tsconfig.json', '{}'),
        makeMockFile('my-app/web/a.ts', ''),
      ]),
    );
    expect(result.files.map((file) => file.path)).toEqual(['/web/a.ts']);
    expect(result.aliasConfigs).toEqual({
      root: '',
      files: [
        { path: '/tsconfig.json', content: '{"a":1}' },
        { path: '/web/tsconfig.app.json', content: '{"b":1}' },
      ],
    });
  });

  it('propagates AbortError when signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const fileList = toFileList([makeMockFile('my-app/src/a.ts', 'export const a = 1;')]);

    await expect(readFileList(fileList, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

function makeFileHandle(
  name: string,
  content: string,
  options: { sizeOverride?: number; throwOnRead?: boolean } = {},
): FileSystemFileHandle {
  return {
    kind: 'file',
    name,
    getFile: async () => {
      if (options.throwOnRead) {
        throw new Error('Permission denied');
      }
      const file = new File([content], name);
      if (options.sizeOverride !== undefined) {
        Object.defineProperty(file, 'size', { value: options.sizeOverride });
      }
      return file;
    },
  } as unknown as FileSystemFileHandle;
}

function makeDirectoryHandle(
  name: string,
  entries: Array<FileSystemFileHandle | FileSystemDirectoryHandle>,
): FileSystemDirectoryHandle {
  return {
    kind: 'directory',
    name,
    values: async function* () {
      for (const entry of entries) {
        yield entry;
      }
    },
  } as unknown as FileSystemDirectoryHandle;
}

describe('fileSystem readDirectory', () => {
  it('reads nested source files while skipping excluded folders, oversized files, and recording read errors', async () => {
    const root = makeDirectoryHandle('project', [
      makeDirectoryHandle('node_modules', [makeFileHandle('dep.js', 'export const d = 1;')]),
      makeDirectoryHandle('.vscode', [makeFileHandle('settings.json', '{}')]),
      makeDirectoryHandle('src', [
        makeFileHandle('App.tsx', 'export default function App() { return null; }'),
        makeFileHandle('big.ts', 'x', { sizeOverride: MAX_FILE_SIZE_BYTES + 10 }),
        makeFileHandle('broken.ts', '', { throwOnRead: true }),
      ]),
      makeFileHandle('package.json', '{}'),
    ]);

    const result = await readDirectory(root);
    expect(result.files).toEqual([
      {
        name: 'App.tsx',
        path: '/src/App.tsx',
        content: 'export default function App() { return null; }',
        language: 'tsx',
      },
    ]);
    expect(result.summary).toEqual({
      skippedLarge: 1,
      skippedUnsupported: 1,
      readErrors: 1,
    });
  });

  it('aborts cleanly during directory traversal', async () => {
    const controller = new AbortController();
    controller.abort();
    const root = makeDirectoryHandle('project', [makeFileHandle('a.ts', 'export const a = 1;')]);

    await expect(readDirectory(root, { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('sorts files by path and skips a subfolder it may not read', async () => {
    const locked = {
      kind: 'directory',
      name: 'locked',
      values: () => {
        throw new DOMException('denied', 'NotAllowedError');
      },
    } as unknown as FileSystemDirectoryHandle;
    const root = makeDirectoryHandle('project', [
      makeFileHandle('b.ts', ''),
      locked,
      makeFileHandle('a.ts', ''),
    ]);

    const result = await readDirectory(root);
    expect(result.files.map((file) => file.path)).toEqual(['/a.ts', '/b.ts']);
    expect(result.summary.readErrors).toBe(1);
  });
});
