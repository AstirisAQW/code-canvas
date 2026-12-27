import { describe, expect, it } from 'vitest';
import type { FileNodeData } from '../types';
import { extractSymbols } from './symbolExtractor';

describe('extractSymbols', () => {
  it('extracts JS/TS top-level declarations and distinguishes React components in TSX', () => {
    const file: FileNodeData = {
      name: 'Dashboard.tsx',
      path: '/src/Dashboard.tsx',
      language: 'typescript',
      content: [
        'import React from "react";',
        '',
        'export interface DashboardProps {',
        '  title: string;',
        '}',
        '',
        'export type MetricId = string;',
        '',
        'export enum Status { Active, Idle }',
        '',
        'export const MAX_ITEMS = 50;',
        'const privateConst = 10;',
        '',
        'export class MetricsStore {}',
        '',
        'export function Dashboard({ title }: DashboardProps) {',
        '  function innerHelper() {}',
        '  return <div>{title}</div>;',
        '}',
        '',
        'const helperFn = (x: number) => x + 1;',
        'export const MetricCard = React.memo(() => <div />);',
      ].join('\n'),
    };

    const symbols = extractSymbols(file);

    expect(symbols.map((s) => [s.name, s.kind, s.exported, s.line])).toEqual([
      ['DashboardProps', 'interface', true, 2],
      ['MetricId', 'type', true, 6],
      ['Status', 'enum', true, 8],
      ['MAX_ITEMS', 'const', true, 10],
      ['MetricsStore', 'class', true, 13],
      ['Dashboard', 'component', true, 15],
      ['helperFn', 'function', false, 20],
      ['MetricCard', 'component', true, 21],
    ]);
  });

  it('ignores declarations inside block comments and line comments', () => {
    const file: FileNodeData = {
      name: 'utils.ts',
      path: '/src/utils.ts',
      language: 'typescript',
      content: [
        '/* export function FakeOne() {}',
        'export class FakeTwo {}',
        '*/',
        '// export const FAKE_THREE = 1;',
        'export async function fetchData() {}',
      ].join('\n'),
    };

    const symbols = extractSymbols(file);
    expect(symbols.map((s) => [s.name, s.kind, s.line])).toEqual([['fetchData', 'function', 4]]);
  });

  it('does not treat /* inside string literals as a block comment start', () => {
    const file: FileNodeData = {
      name: 'routes.ts',
      path: '/src/routes.ts',
      language: 'typescript',
      content: [
        "export const MATCH_ALL = '/api/*';",
        'export function handleRequest() { return MATCH_ALL; }',
      ].join('\n'),
    };

    const symbols = extractSymbols(file);
    expect(symbols.map((s) => [s.name, s.kind, s.line])).toEqual([
      ['MATCH_ALL', 'const', 0],
      ['handleRequest', 'function', 1],
    ]);
  });

  it('ignores JSX contractions and fake declarations inside backtick template literals', () => {
    const file: FileNodeData = {
      name: 'Fixture.tsx',
      path: '/src/Fixture.tsx',
      language: 'tsx',
      content: [
        'export function Notice() {',
        "  return <p>Don't close this panel</p>;",
        '}',
        '// export function CommentedOut() {}',
        'export const SAMPLE = `',
        'export function FakeTemplateSymbol() {}',
        '`;',
        'export function RealAfterTemplate() {}',
      ].join('\n'),
    };

    const symbols = extractSymbols(file);
    expect(symbols.map((s) => [s.name, s.kind, s.line])).toEqual([
      ['Notice', 'component', 0],
      ['SAMPLE', 'const', 4],
      ['RealAfterTemplate', 'component', 7],
    ]);
  });

  it('skips regex literals containing backticks or /* without hiding later symbols', () => {
    const file: FileNodeData = {
      name: 'matcher.tsx',
      path: '/src/matcher.tsx',
      language: 'tsx',
      content: [
        'export function parseFence(line: string) {',
        '  const a = line.match(/^(`{3,}|~{3,})/);',
        '  const b = line.match(/\\/\\*/);',
        '  return <span>{a?.[0]}</span><span>{b?.[0]}</span>;',
        '}',
        'export function extractSymbols() { return []; }',
      ].join('\n'),
    };

    const symbols = extractSymbols(file);
    expect(symbols.map((s) => [s.name, s.kind, s.line])).toEqual([
      ['parseFence', 'function', 0],
      ['extractSymbols', 'function', 5],
    ]);
  });

  it('extracts Markdown headings while ignoring hashes inside fenced code blocks', () => {
    const file: FileNodeData = {
      name: 'GUIDE.md',
      path: '/docs/GUIDE.md',
      language: 'markdown',
      content: [
        '# Architecture',
        '```bash',
        '# Not a heading',
        'npm run build',
        '```',
        '## Search Engine ###',
      ].join('\n'),
    };

    const symbols = extractSymbols(file);
    expect(symbols.map((s) => [s.name, s.kind, s.line])).toEqual([
      ['Architecture', 'heading', 0],
      ['Search Engine', 'heading', 5],
    ]);
  });

  it('extracts top-level CSS selectors and @keyframes while skipping nested rules and @import', () => {
    const file: FileNodeData = {
      name: 'index.css',
      path: '/src/index.css',
      language: 'css',
      content: [
        '@import "tailwindcss";',
        '/* .commented-out { color: red; } */',
        '.sidebar {',
        '  width: 250px;',
        '}',
        '@media (max-width: 640px) {',
        '  .nested-rule {',
        '    display: none;',
        '  }',
        '}',
        '@keyframes pulse-line {',
        '  from { opacity: 1; }',
        '}',
      ].join('\n'),
    };

    const symbols = extractSymbols(file);
    expect(symbols.map((s) => [s.name, s.kind, s.line])).toEqual([
      ['.sidebar', 'selector', 2],
      ['@keyframes pulse-line', 'selector', 10],
    ]);
  });

  it('finds nested generics, typed and multi-line arrows, and generators', () => {
    const content = [
      'type A<T extends Record<string, B>> = T;',
      'const typed: (a: string) => void = () => {};',
      'const multi = (',
      '  a: string,',
      '): string => a;',
      'const notAFunction = (',
      '  1 + 2',
      ');',
      'function *gen() {}',
    ].join('\n');
    const symbols = extractSymbols({ name: 'a.ts', path: '/a.ts', language: 'typescript', content });
    expect(symbols.map((s) => [s.name, s.kind, s.line])).toEqual([
      ['A', 'type', 0],
      ['typed', 'function', 1],
      ['multi', 'function', 2],
      ['gen', 'function', 8],
    ]);
  });

  it('lists every name of a destructured export', () => {
    const content = [
      'export const { inc, dec: down = 1, ...rest } = slice.actions;',
      'export const [',
      '  first,',
      '] = list;',
      'const { hidden } = slice;',
    ].join('\n');
    const symbols = extractSymbols({ name: 'a.ts', path: '/a.ts', language: 'typescript', content });
    expect(symbols.map((s) => [s.name, s.kind, s.line])).toEqual([
      ['inc', 'const', 0],
      ['down', 'const', 0],
      ['rest', 'const', 0],
      ['first', 'const', 1],
    ]);
  });

  it('keeps # in a heading name but drops closing marks', () => {
    const content = '## C#\n## Title ##';
    const symbols = extractSymbols({ name: 'a.md', path: '/a.md', language: 'markdown', content });
    expect(symbols.map((symbol) => symbol.name)).toEqual(['C#', 'Title']);
  });

  it.each([
    ['a.ts', 'const a: ' + ' '.repeat(200_000) + 'b'],
    ['a.md', '# a' + ' '.repeat(200_000) + 'b'],
  ])('reads a hostile %s quickly', (name, content) => {
    const start = performance.now();
    extractSymbols({ name, path: `/${name}`, language: 'typescript', content });
    expect(performance.now() - start).toBeLessThan(4000);
  });
});
