import {
  buildGitHubQueryString,
  findInvalidGitHubField,
  type GitHubRepoTarget,
} from '../domain/github/githubUrl';
import type { WorkspaceError } from '../domain/types';
import { GitHubLoadError } from '../infrastructure/githubRepository';

export const INVALID_FIELD_ERRORS: Record<'repo' | 'branch' | 'subpath', WorkspaceError> = {
  repo: {
    title: 'Invalid GitHub repository',
    message: 'Enter owner/repo or a valid https://github.com/owner/repo URL.',
  },
  branch: {
    title: 'Invalid branch',
    message: 'A branch name cannot contain spaces, or "." or ".." as a part.',
  },
  subpath: {
    title: 'Invalid folder',
    message: 'Enter a folder inside the repository, such as packages/react, without "." or "..".',
  },
};

/** Finds what is wrong in a shared `?repo=` address. Returns null for a valid or normal address. */
export function getSharedLinkError(search: string): WorkspaceError | null {
  const params = new URLSearchParams(search);
  const repo = params.get('repo')?.trim();
  if (!repo) return null;
  const field = findInvalidGitHubField(repo, params.get('branch') ?? '', params.get('path') ?? '');
  return (
    field && {
      ...INVALID_FIELD_ERRORS[field],
      recoveryHint: 'The link you opened is not correct. Check it, or open a repository here.',
    }
  );
}

export function formatWorkspaceError(caughtError: unknown): WorkspaceError {
  if (caughtError instanceof DOMException) {
    if (caughtError.name === 'NotAllowedError' || caughtError.name === 'SecurityError') {
      return {
        title: 'Folder access was blocked',
        message: 'Your browser did not grant read permission for the selected folder.',
        recoveryHint: 'Retry and allow folder access, or load the Sample Project instead.',
      };
    }
    if (caughtError.name === 'NotFoundError') {
      return {
        title: 'Folder could not be found',
        message: 'The selected folder may have been moved or removed.',
        recoveryHint: 'Choose another folder or load the Sample Project.',
      };
    }
  }

  return {
    title: 'Could not open folder',
    message: 'An unexpected error prevented reading files from this folder.',
    recoveryHint: 'Try choosing another folder or load the Sample Project.',
  };
}

export function formatGitHubError(caughtError: unknown): WorkspaceError {
  if (caughtError instanceof GitHubLoadError) {
    if (caughtError.code === 'not_found') {
      return {
        title: 'Repository not found',
        message: caughtError.message,
        recoveryHint: 'Double-check the owner/repo spelling and ensure the repository is public.',
      };
    }
    if (caughtError.code === 'rate_limited') {
      const resetNote = caughtError.resetAt
        ? ` Rate limit resets around ${new Date(caughtError.resetAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`
        : '';
      return {
        title: 'GitHub rate limit reached',
        message: `Unauthenticated GitHub API requests are limited to 60 per hour.${resetNote}`,
        recoveryHint: 'Wait for the limit to reset, or open a local folder instead.',
      };
    }
    if (caughtError.code === 'invalid_branch') {
      return {
        title: 'Branch not found',
        message: caughtError.message,
        recoveryHint: 'Leave the branch field blank to use the repository default branch.',
      };
    }
    if (caughtError.code === 'invalid_folder') {
      return {
        title: 'Folder not found',
        message: caughtError.message,
        recoveryHint: 'Check the folder name and its capital letters, or leave the folder blank.',
      };
    }
    if (caughtError.code === 'empty_repo') {
      return {
        title: 'Repository is empty',
        message: caughtError.message,
        recoveryHint: 'Choose a public repository that contains source files.',
      };
    }
    return {
      title: 'Could not reach GitHub',
      message: caughtError.message,
      recoveryHint: 'Check your network connection and try again.',
    };
  }

  return {
    title: 'Could not load GitHub repository',
    message: 'An unexpected error prevented reading files from GitHub.',
    recoveryHint: 'Try again or open a local folder instead.',
  };
}

export function syncUrlWithGitHubTarget(target: GitHubRepoTarget | null): void {
  try {
    const url = new URL(window.location.href);
    if (target) {
      const query = buildGitHubQueryString(target);
      window.history.replaceState(null, '', `${url.pathname}${query}${url.hash}`);
    } else if (
      url.searchParams.has('repo') ||
      url.searchParams.has('branch') ||
      url.searchParams.has('path')
    ) {
      url.searchParams.delete('repo');
      url.searchParams.delete('branch');
      url.searchParams.delete('path');
      const remaining = url.searchParams.toString();
      window.history.replaceState(
        null,
        '',
        `${url.pathname}${remaining ? `?${remaining}` : ''}${url.hash}`,
      );
    }
  } catch {
    return;
  }
}
