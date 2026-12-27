import type { AliasConfigs, FileNodeData } from '../types';
import { resolvePath, stripCommentsPreservingLines } from './importParser';

interface AliasRules {
  /** Relative targets in `paths` start here. */
  pathsBase: string;
  paths: Record<string, unknown>;
  baseUrl: string | null;
}

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject {
  return typeof value === 'object' && value !== null ? (value as JsonObject) : {};
}

/** Config files allow comments and trailing commas, which JSON.parse does not. */
function parseConfig(content: string): JsonObject {
  try {
    return asObject(
      JSON.parse(stripCommentsPreservingLines(content).replace(/,(?=\s*[}\]])/g, '')),
    );
  } catch {
    return {};
  }
}

function getFolder(path: string): string {
  return path.slice(0, path.lastIndexOf('/'));
}

/** Lists, for each relative `extends`, the paths where that config can be. */
export function getExtendedConfigPaths(path: string, content: string): string[][] {
  return [parseConfig(content).extends]
    .flat()
    .filter((value): value is string => typeof value === 'string' && value.startsWith('.'))
    .map((value) => {
      const target = resolvePath(path, value);
      return [target, `${target}.json`, `${target}/tsconfig.json`];
    });
}

function matchPattern(pattern: string, specifier: string): string | null {
  const starIndex = pattern.indexOf('*');
  if (starIndex === -1) return pattern === specifier ? '' : null;
  const prefix = pattern.slice(0, starIndex);
  const suffix = pattern.slice(starIndex + 1);
  if (specifier.length < prefix.length + suffix.length) return null;
  if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) return null;
  return specifier.slice(prefix.length, specifier.length - suffix.length);
}

/** An exact pattern wins, then the pattern with the longest text before the `*`. */
function findBestPattern(patterns: string[], specifier: string): string | undefined {
  const rank = (pattern: string) =>
    pattern.includes('*') ? pattern.indexOf('*') : Number.POSITIVE_INFINITY;
  return patterns
    .filter((pattern) => matchPattern(pattern, specifier) !== null)
    .sort((left, right) => rank(right) - rank(left))[0];
}

export type AliasResolver = (fromPath: string, specifier: string) => string[];

/**
 * Returns a function that lists the paths, best first, that a non-relative import can mean.
 * The paths have no file extension, and the files may not exist.
 */
export function createAliasResolver(
  configs: AliasConfigs = { root: '', files: [] },
  files: FileNodeData[] = [],
): AliasResolver {
  const { root } = configs;
  const contentByPath = new Map<string, string>();
  // A config can extend a JSON file with any name.
  for (const file of files) {
    if (file.language === 'json') contentByPath.set(root + file.path, file.content);
  }
  const configPathsByFolder = new Map<string, string[]>();
  for (const { path, content } of configs.files) {
    contentByPath.set(path, content);
    const folder = getFolder(path);
    configPathsByFolder.set(folder, [...(configPathsByFolder.get(folder) ?? []), path]);
  }

  function readRules(path: string, visited: string[] = []): AliasRules {
    const content = contentByPath.get(path) ?? '';
    let rules: AliasRules = { pathsBase: '', paths: {}, baseUrl: null };
    for (const candidates of getExtendedConfigPaths(path, content)) {
      const parent = candidates.find((candidate) => contentByPath.has(candidate));
      if (!parent || visited.includes(parent)) continue;
      const inherited = readRules(parent, [...visited, path]);
      rules = {
        ...(Object.keys(inherited.paths).length > 0 ? inherited : rules),
        baseUrl: inherited.baseUrl ?? rules.baseUrl,
      };
    }

    const options = asObject(parseConfig(content).compilerOptions);
    if (typeof options.baseUrl === 'string') rules.baseUrl = resolvePath(path, options.baseUrl);
    if (options.paths) {
      rules.paths = asObject(options.paths);
      rules.pathsBase = getFolder(path);
    }
    return rules;
  }

  const rulesByFolder = new Map<string, AliasRules[]>();

  /** Uses the closest folder, going up, that has a config with aliases. */
  function findRules(folder: string): AliasRules[] {
    const cached = rulesByFolder.get(folder);
    if (cached) return cached;
    // `tsconfig.json` sorts after `tsconfig.app.json`, but it is the main config.
    const isMain = (path: string) => /\/[tj]sconfig\.json$/.test(path);
    let rules = (configPathsByFolder.get(folder) ?? [])
      .sort((left, right) => Number(isMain(right)) - Number(isMain(left)))
      .map((path) => readRules(path))
      .filter((rule) => rule.baseUrl !== null || Object.keys(rule.paths).length > 0);
    if (rules.length === 0 && folder !== '') rules = findRules(getFolder(folder));
    rulesByFolder.set(folder, rules);
    return rules;
  }

  return function resolveAlias(fromPath, specifier) {
    const candidates: string[] = [];
    let hasPattern = false;

    for (const { paths, pathsBase, baseUrl } of findRules(getFolder(root + fromPath))) {
      const pattern = findBestPattern(Object.keys(paths), specifier);
      if (pattern !== undefined) {
        hasPattern = true;
        const matched = matchPattern(pattern, specifier) ?? '';
        for (const target of [paths[pattern]].flat()) {
          if (typeof target !== 'string') continue;
          candidates.push(
            resolvePath(`${baseUrl ?? pathsBase}/`, target.replace('*', () => matched)),
          );
        }
      }
      if (baseUrl !== null) candidates.push(resolvePath(`${baseUrl}/`, specifier));
    }

    // Only the opened folder is on the map.
    const visible = candidates
      .filter((path) => path.startsWith(`${root}/`))
      .map((path) => path.slice(root.length));
    if (hasPattern || !specifier.startsWith('@/')) return visible;
    // No config explains `@/`: try the two usual meanings.
    const rest = specifier.slice(2);
    return [...visible, resolvePath('/', rest), resolvePath('/src/', rest)];
  };
}
