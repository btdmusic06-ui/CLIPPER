export const RELEASES_BASE_URL = 'https://github.com/btdmusic06-ui/CLIPPER-download/releases/';
export const RELEASES_PAGE_URL = 'https://github.com/btdmusic06-ui/CLIPPER-download/releases';
export const LATEST_YML_URL =
  'https://github.com/btdmusic06-ui/CLIPPER-download/releases/latest/download/latest.yml';
export const LATEST_API_URL =
  'https://api.github.com/repos/btdmusic06-ui/CLIPPER-download/releases/latest';

export interface ReleaseInfo {
  version: string;
  tag: string;
  setupFilename: string;
  setupUrl: string;
  setupSizeBytes: number | null;
  setupSha256: string | null;
  portableFilename: string | null;
  portableUrl: string | null;
  portableSizeBytes: number | null;
  portableSha256: string | null;
  releaseDate: string | null;
  releasesUrl: string;
  source: 'latest-yml' | 'github-api' | 'fallback';
}

export const FALLBACK_RELEASE: ReleaseInfo = {
  version: '1.0.38',
  tag: 'v1.0.38',
  setupFilename: 'CLIPPER-Setup-1.0.38.exe',
  setupUrl:
    'https://github.com/btdmusic06-ui/CLIPPER-download/releases/download/v1.0.38/CLIPPER-Setup-1.0.38.exe',
  setupSizeBytes: 127942559,
  setupSha256: '428ee698d74d5b848a8af03ad8a3cc7133ed59420ba063a93ae0ab23ab13fcd1',
  portableFilename: 'CLIPPER-1.0.38-portable.exe',
  portableUrl:
    'https://github.com/btdmusic06-ui/CLIPPER-download/releases/download/v1.0.38/CLIPPER-1.0.38-portable.exe',
  portableSizeBytes: 116993909,
  portableSha256: 'be9a34dfa32cde63e18c2c2901b8b783c016a75da1a7166d1ec8ffb393897bb0',
  releaseDate: '2026-12-28T13:55:58Z',
  releasesUrl: RELEASES_PAGE_URL,
  source: 'fallback',
};

const VERSION_RE = /^\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?$/;
const SAFE_EXE_RE = /^[A-Za-z0-9._-]+\.exe$/i;
const SHA256_RE = /^(?:sha256:)?([a-f0-9]{64})$/i;

export function isSafeExeFilename(name: string): boolean {
  return SAFE_EXE_RE.test(name) && !name.includes('..');
}

export function isAllowedReleaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname !== 'github.com') return false;
    if (parsed.username || parsed.password) return false;
    if (!parsed.pathname.startsWith('/btdmusic06-ui/CLIPPER-download/releases/')) return false;
    if (parsed.pathname.includes('..') || parsed.pathname.includes('\\')) return false;
    return parsed.href.startsWith(RELEASES_BASE_URL);
  } catch {
    return false;
  }
}

export function normalizeSha256(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const match = SHA256_RE.exec(raw.trim());
  return match ? match[1].toLowerCase() : null;
}

export function formatBytes(bytes: number | null | undefined): string | null {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return null;
  const mib = bytes / (1024 * 1024);
  if (mib >= 1) return `${mib.toFixed(1)} MB`;
  const kib = bytes / 1024;
  return `${Math.round(kib)} KB`;
}

export function formatReleaseDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString().slice(0, 10);
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export interface ParsedLatestYml {
  version: string;
  tag: string;
  setupFilename: string;
  setupUrl: string;
  setupSizeBytes: number | null;
  releaseDate: string | null;
}

export function parseLatestYml(text: string): ParsedLatestYml | null {
  if (!text || text.length > 16_384) return null;
  let version = '';
  let pathName = '';
  let fileUrl = '';
  let sizeBytes: number | null = null;
  let releaseDate: string | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const versionMatch = /^version:\s*(.+)$/.exec(line);
    if (versionMatch) {
      version = unquoteYamlScalar(versionMatch[1]);
      continue;
    }
    const pathMatch = /^path:\s*(.+)$/.exec(line);
    if (pathMatch) {
      pathName = unquoteYamlScalar(pathMatch[1]);
      continue;
    }
    const urlMatch = /^-\s*url:\s*(.+)$/.exec(line);
    if (urlMatch && !fileUrl) {
      fileUrl = unquoteYamlScalar(urlMatch[1]);
      continue;
    }
    const sizeMatch = /^size:\s*(\d+)$/.exec(line);
    if (sizeMatch && sizeBytes === null) {
      const parsed = Number.parseInt(sizeMatch[1], 10);
      if (Number.isSafeInteger(parsed) && parsed > 0) sizeBytes = parsed;
      continue;
    }
    const dateMatch = /^releaseDate:\s*(.+)$/.exec(line);
    if (dateMatch) {
      const candidate = unquoteYamlScalar(dateMatch[1]);
      if (!Number.isNaN(Date.parse(candidate))) releaseDate = candidate;
    }
  }

  const filename = pathName || fileUrl;
  if (!VERSION_RE.test(version) || !isSafeExeFilename(filename)) return null;
  const tag = `v${version}`;
  const setupUrl = `${RELEASES_BASE_URL}download/${tag}/${filename}`;
  if (!isAllowedReleaseUrl(setupUrl)) return null;

  return {
    version,
    tag,
    setupFilename: filename,
    setupUrl,
    setupSizeBytes: sizeBytes,
    releaseDate,
  };
}

interface GithubAssetLike {
  name?: unknown;
  size?: unknown;
  digest?: unknown;
  browser_download_url?: unknown;
}

interface GithubReleaseLike {
  tag_name?: unknown;
  published_at?: unknown;
  assets?: unknown;
}

export function parseGithubReleasePayload(payload: unknown): ReleaseInfo | null {
  if (!payload || typeof payload !== 'object') return null;
  const release = payload as GithubReleaseLike;
  if (typeof release.tag_name !== 'string' || !Array.isArray(release.assets)) return null;

  const tag = release.tag_name.trim();
  const version = tag.replace(/^v/i, '');
  if (!VERSION_RE.test(version)) return null;

  const assets = release.assets.filter(
    (item): item is GithubAssetLike => Boolean(item) && typeof item === 'object',
  );

  const setup = assets.find(
    (a) =>
      typeof a.name === 'string' &&
      isSafeExeFilename(a.name) &&
      /setup.*\.exe$/i.test(a.name) &&
      typeof a.browser_download_url === 'string' &&
      isAllowedReleaseUrl(a.browser_download_url),
  );
  if (!setup || typeof setup.name !== 'string' || typeof setup.browser_download_url !== 'string') {
    return null;
  }

  const portable = assets.find(
    (a) =>
      typeof a.name === 'string' &&
      isSafeExeFilename(a.name) &&
      /portable.*\.exe$/i.test(a.name) &&
      typeof a.browser_download_url === 'string' &&
      isAllowedReleaseUrl(a.browser_download_url),
  );

  const releaseDate =
    typeof release.published_at === 'string' && !Number.isNaN(Date.parse(release.published_at))
      ? release.published_at
      : null;

  return {
    version,
    tag,
    setupFilename: setup.name,
    setupUrl: setup.browser_download_url,
    setupSizeBytes: typeof setup.size === 'number' && setup.size > 0 ? setup.size : null,
    setupSha256: normalizeSha256(setup.digest),
    portableFilename: typeof portable?.name === 'string' ? portable.name : null,
    portableUrl:
      typeof portable?.browser_download_url === 'string' ? portable.browser_download_url : null,
    portableSizeBytes:
      typeof portable?.size === 'number' && portable.size > 0 ? portable.size : null,
    portableSha256: normalizeSha256(portable?.digest),
    releaseDate,
    releasesUrl: RELEASES_PAGE_URL,
    source: 'github-api',
  };
}

type NextFetchInit = RequestInit & { next?: { revalidate?: number } };

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<Response> {
  const init: NextFetchInit = {
    headers,
    next: { revalidate: 600 },
    signal: AbortSignal.timeout(timeoutMs),
  };
  return fetchImpl(url, init);
}

export async function getLatestRelease(options?: {
  fetchImpl?: typeof fetch;
  includeApiDetails?: boolean;
  timeoutMs?: number;
}): Promise<ReleaseInfo> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const includeApiDetails = options?.includeApiDetails ?? false;
  const timeoutMs = options?.timeoutMs ?? 5000;

  let ymlRelease: ParsedLatestYml | null = null;
  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      LATEST_YML_URL,
      { 'User-Agent': 'clipex-website' },
      timeoutMs,
    );
    if (res.ok) {
      ymlRelease = parseLatestYml(await res.text());
    }
  } catch {
    // Fall through to GitHub API or verified fallback.
  }

  let apiRelease: ReleaseInfo | null = null;
  if (includeApiDetails || !ymlRelease) {
    try {
      const res = await fetchWithTimeout(
        fetchImpl,
        LATEST_API_URL,
        { Accept: 'application/vnd.github+json', 'User-Agent': 'clipex-website' },
        timeoutMs,
      );
      if (res.ok) {
        apiRelease = parseGithubReleasePayload(await res.json());
      }
    } catch {
      // Non-fatal if GitHub REST API is rate-limited or unreachable.
    }
  }

  if (ymlRelease) {
    // Enrich with GitHub API SHA-256 & portable asset only when versions match.
    if (apiRelease && apiRelease.version === ymlRelease.version) {
      return {
        ...apiRelease,
        setupUrl: isAllowedReleaseUrl(apiRelease.setupUrl)
          ? apiRelease.setupUrl
          : ymlRelease.setupUrl,
        setupSizeBytes: apiRelease.setupSizeBytes ?? ymlRelease.setupSizeBytes,
        releaseDate: apiRelease.releaseDate ?? ymlRelease.releaseDate,
        source: 'latest-yml',
      };
    }
    // If latest.yml matches our pinned fallback release, keep its verified SHA-256 & portable asset.
    if (ymlRelease.version === FALLBACK_RELEASE.version) {
      return {
        ...FALLBACK_RELEASE,
        setupFilename: ymlRelease.setupFilename,
        setupUrl: ymlRelease.setupUrl,
        setupSizeBytes: ymlRelease.setupSizeBytes ?? FALLBACK_RELEASE.setupSizeBytes,
        releaseDate: ymlRelease.releaseDate ?? FALLBACK_RELEASE.releaseDate,
        source: 'latest-yml',
      };
    }
    // Newer release via latest.yml when GitHub API is unavailable: never attach stale checksums.
    return {
      version: ymlRelease.version,
      tag: ymlRelease.tag,
      setupFilename: ymlRelease.setupFilename,
      setupUrl: ymlRelease.setupUrl,
      setupSizeBytes: ymlRelease.setupSizeBytes,
      setupSha256: null,
      portableFilename: null,
      portableUrl: null,
      portableSizeBytes: null,
      portableSha256: null,
      releaseDate: ymlRelease.releaseDate,
      releasesUrl: RELEASES_PAGE_URL,
      source: 'latest-yml',
    };
  }

  if (apiRelease && isAllowedReleaseUrl(apiRelease.setupUrl)) {
    return apiRelease;
  }

  return FALLBACK_RELEASE;
}
