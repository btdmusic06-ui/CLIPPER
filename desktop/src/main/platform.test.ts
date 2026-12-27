import { describe, expect, it } from 'vitest';
import { desktopHomePath, localEngineBlock, macFfmpegCandidates, nativeMacBinary, packagedAutoUpdates } from './platform';

describe('native platform prerequisites', () => {
  it('only admits native Apple Silicon local engines on macOS 14+', () => {
    expect(localEngineBlock('darwin', 'arm64', '23.6.0')).toBeNull();
    expect(localEngineBlock('darwin', 'arm64', '25.1.0')).toBeNull();
    expect(localEngineBlock('darwin', 'arm64', '22.5.0')).toMatch(/macOS 14/);
    expect(localEngineBlock('darwin', 'x64', '24.6.0')).toMatch(/Intel Mac/);
    expect(localEngineBlock('win32', 'x64', '10.0.26300')).toBeNull();
  });
  it('keeps the existing Windows per-user home and the CLIPEX Mac Application Support home', () => {
    expect(desktopHomePath('win32', 'C:\\Users\\Test\\AppData\\Roaming', 'C:\\Users\\Test\\AppData\\Roaming\\CLIPEX', 'C:\\Users\\Test\\AppData\\Local')).toBe('C:\\Users\\Test\\AppData\\Local\\CLIPPER');
    expect(desktopHomePath('darwin', '/Users/test/Library/Application Support', '/Users/test/Library/Application Support/CLIPEX')).toBe('/Users/test/Library/Application Support/CLIPPER');
    expect(desktopHomePath('darwin', '/Users/test/Library/Application Support', '/no', undefined, ' /tmp/isolated ')).toBe('/tmp/isolated');
  });
  it('finds standard Mac paths even without interactive shell PATH and rejects relative entries', () => {
    expect(macFfmpegCandidates('arm64', '/custom/bin', '/usr/bin:.:/custom/bin:/opt/homebrew/bin')).toEqual(['/custom/bin', '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin']);
    expect(macFfmpegCandidates('x64')[0]).toBe('/usr/local/bin');
    expect(nativeMacBinary('Mach-O 64-bit executable arm64','arm64')).toBe(true);
    expect(nativeMacBinary('Mach-O 64-bit executable x86_64','arm64')).toBe(false);
    expect(nativeMacBinary('Mach-O universal binary [x86_64: Mach-O] [arm64: Mach-O]', 'arm64')).toBe(true);
    expect(nativeMacBinary('ASCII executable shell script','arm64')).toBe(false);
  });
  it('never sends Mac test builds to the Windows updater', () => {
    expect(packagedAutoUpdates('win32', true)).toBe(true);
    expect(packagedAutoUpdates('win32', false)).toBe(false);
    expect(packagedAutoUpdates('darwin', true)).toBe(false);
  });
});
