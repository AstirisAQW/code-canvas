import { describe, expect, it } from 'vitest';
import {
  buildGitHubQueryString,
  formatGitHubDisplayName,
  parseGitHubQueryParams,
  parseGitHubRepoInput,
} from './githubUrl';

describe('githubUrl domain', () => {
  it('parses shorthand owner/repo and strips .git suffix', () => {
    expect(parseGitHubRepoInput('pmndrs/zustand')).toEqual({
      owner: 'pmndrs',
      repo: 'zustand',
      branch: undefined,
      subpath: undefined,
    });

    expect(parseGitHubRepoInput('pmndrs/zustand.git')).toEqual({
      owner: 'pmndrs',
      repo: 'zustand',
      branch: undefined,
      subpath: undefined,
    });
  });

  it('parses full GitHub URLs with tree branch and subpath', () => {
    expect(
      parseGitHubRepoInput('https://github.com/vercel/next.js/tree/canary/packages/next-env/'),
    ).toEqual({
      owner: 'vercel',
      repo: 'next.js',
      branch: 'canary',
      subpath: 'packages/next-env',
    });

    expect(parseGitHubRepoInput('github.com/facebook/react/tree/main/packages/react')).toEqual({
      owner: 'facebook',
      repo: 'react',
      branch: 'main',
      subpath: 'packages/react',
    });
  });

  it('drops filename when pasting a GitHub blob link and respects explicit overrides', () => {
    expect(
      parseGitHubRepoInput('https://github.com/pmndrs/zustand/blob/main/src/react.ts'),
    ).toEqual({
      owner: 'pmndrs',
      repo: 'zustand',
      branch: 'main',
      subpath: 'src',
    });

    expect(
      parseGitHubRepoInput('https://github.com/pmndrs/zustand/tree/main/src', {
        branch: 'v5',
        subpath: '/src/vanilla/',
      }),
    ).toEqual({
      owner: 'pmndrs',
      repo: 'zustand',
      branch: 'v5',
      subpath: 'src/vanilla',
    });

    expect(
      parseGitHubRepoInput('https://github.com/pmndrs/zustand/tree/main/src', {
        branch: '',
        subpath: '',
      }),
    ).toEqual({
      owner: 'pmndrs',
      repo: 'zustand',
      branch: undefined,
      subpath: undefined,
    });
  });

  it('rejects non-GitHub hosts, malformed inputs, and path traversal', () => {
    expect(parseGitHubRepoInput('https://gitlab.com/foo/bar')).toBeNull();
    expect(parseGitHubRepoInput('just-one-segment')).toBeNull();
    expect(parseGitHubRepoInput('a/b/c')).toBeNull();
    expect(parseGitHubRepoInput('')).toBeNull();
    expect(parseGitHubRepoInput('pmndrs/zustand', { branch: '../../etc' })).toBeNull();
    expect(
      parseGitHubRepoInput('pmndrs/zustand', { subpath: '../secrets' }),
    ).toEqual({
      owner: 'pmndrs',
      repo: 'zustand',
      branch: undefined,
      subpath: undefined,
    });
    expect(parseGitHubRepoInput('pmndrs/zustand', { branch: '../../evil' })).toBeNull();
    expect(parseGitHubQueryParams('?repo=pmndrs/zustand&branch=../main')).toBeNull();
  });

  it('round-trips shareable query params and formats display names', () => {
    const target = {
      owner: 'vercel',
      repo: 'next.js',
      branch: 'canary',
      subpath: 'packages/next-env',
    };

    const query = buildGitHubQueryString(target);
    expect(query).toBe('?repo=vercel/next.js&branch=canary&path=packages/next-env');
    expect(parseGitHubQueryParams(query)).toEqual(target);
    expect(formatGitHubDisplayName(target)).toBe('vercel/next.js/packages/next-env');
  });
});
