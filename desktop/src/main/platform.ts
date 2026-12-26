import { posix, win32 } from 'node:path';

/** The macOS shell supports both architectures, but the selected native local dependency
 * profile is native Apple Silicon on macOS 14 (Darwin 23) or newer. Do not install
 * older, unsupported security dependencies on Intel. */
export function localEngineBlock(platform: NodeJS.Platform, arch: string, release: string): string | null {
  if (platform !== 'darwin') return null;
  if (arch !== 'arm64') return 'This Intel Mac test build can open CLIPEX online, but its secure local AI engine is not available yet.';
  const darwinMajor = Number(release.split('.')[0]);
  if (!Number.isInteger(darwinMajor) || darwinMajor < 23) return 'The local Mac engine requires macOS 14 or later on Apple Silicon. You can use CLIPEX online instead.';
  return null;
}

export function desktopHomePath(platform: NodeJS.Platform, baseAppData: string, userData: string,
  localAppData?: string, override?: string): string {
  if (override?.trim()) return override.trim();
  if (platform === 'darwin') return posix.join(baseAppData, 'CLIPPER');
  return (platform === 'win32' ? win32 : posix).join(localAppData || userData, 'CLIPPER');
}

/** Finder launches with a short PATH, so try normal native Homebrew locations.
 * Do not install global packages, run sudo, or use a shell. */
export function macFfmpegCandidates(arch: string, configured?: string, pathEnv?: string): string[] {
  const usual = arch === 'arm64' ? ['/opt/homebrew/bin', '/usr/local/bin'] : ['/usr/local/bin', '/opt/homebrew/bin'];
  const candidates = [configured?.trim(), ...usual, ...(pathEnv || '').split(':')];
  return [...new Set(candidates.filter((v): v is string => Boolean(v && posix.isAbsolute(v))))];
}

export function nativeMacBinary(description: string, arch: string): boolean {
  if (!/Mach-O/i.test(description)) return false;
  return arch === 'arm64' ? /\barm64\w*\b/i.test(description)
    : arch === 'x64' ? /\bx86_64\w*\b/i.test(description) : false;
}

/** Mac test packages are unsigned for distribution (local ad-hoc CI signature
 * only). Never point them at Windows NSIS or attempt Squirrel/Mac updates. */
export function packagedAutoUpdates(platform: NodeJS.Platform, isPackaged: boolean): boolean {
  return platform === 'win32' && isPackaged;
}
