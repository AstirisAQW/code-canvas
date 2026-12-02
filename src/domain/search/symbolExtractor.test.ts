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
});
