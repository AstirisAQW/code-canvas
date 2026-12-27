import { expect, it } from 'vitest';
import { getSharedLinkError } from './workspaceErrors';

it('explains what is wrong in a shared link', () => {
  expect(getSharedLinkError('?repo=notarepo')?.title).toBe('Invalid GitHub repository');
  expect(getSharedLinkError('?repo=org/app&branch=my%20branch')?.title).toBe('Invalid branch');
  expect(getSharedLinkError('?repo=org/app&path=../x')?.title).toBe('Invalid folder');
});

it('accepts valid links and addresses without a repository', () => {
  for (const search of ['', '?repo=', '?theme=dark', '?repo=org/app&branch=feat/x&path=src/ui']) {
    expect(getSharedLinkError(search), search).toBeNull();
  }
});
