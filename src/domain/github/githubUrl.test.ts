import { describe, expect, it } from 'vitest';
import {
  buildGitHubQueryString,
  findInvalidGitHubField,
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
    expect(parseGitHubQueryParams('?repo=pmndrs/zustand&path=../x')).toBeNull();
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

  it('opens the version that a commit link names', () => {
    expect(parseGitHubRepoInput('https://github.com/a/b/commit/abc123')).toEqual({
      owner: 'a',
      repo: 'b',
      branch: 'abc123',
      subpath: undefined,
    });
  });

  it('accepts repository names that start with a dot', () => {
    for (const input of [
      'org/.github',
      'https://github.com/org/.github',
      'https://github.com/org/.github.git',
      'github.com/org/.github/tree/main/profile',
    ]) {
      expect(parseGitHubRepoInput(input), input).toMatchObject({ owner: 'org', repo: '.github' });
    }
    expect(parseGitHubQueryParams('?repo=org/.github')?.repo).toBe('.github');
    for (const input of ['org/.', 'org/..', 'org/.git']) {
      expect(parseGitHubRepoInput(input), input).toBeNull();
    }
  });

  it('names the form field that is wrong', () => {
    expect(findInvalidGitHubField('a', '', '')).toBe('repo');
    expect(findInvalidGitHubField('a/b', 'my branch', '')).toBe('branch');
    expect(findInvalidGitHubField('a/b', 'main', '../x')).toBe('subpath');
    expect(findInvalidGitHubField('a/b', 'feat/x', '/packages/react/')).toBeNull();
    expect(findInvalidGitHubField('a/b', ' ', '/')).toBeNull();
  });
});
