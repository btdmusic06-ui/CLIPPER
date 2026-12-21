// The one address every Download button uses. It forwards to the installer in the
// newest release, so publishing a new version needs no change to the website.
const RELEASES = 'https://github.com/btdmusic06-ui/CLIPPER-download/releases';
const LATEST_API = 'https://api.github.com/repos/btdmusic06-ui/CLIPPER-download/releases/latest';
// Served when GitHub's API cannot be asked, so the click still downloads a file.
const KNOWN_INSTALLER = `${RELEASES}/download/v1.0.0/CLIPPER-Setup-1.0.0.exe`;

export const dynamic = 'force-dynamic';

export async function GET() {
  let target = KNOWN_INSTALLER;
  try {
    const response = await fetch(LATEST_API, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'clipper-website' },
      next: { revalidate: 600 },
    });
    if (response.ok) {
      const release = (await response.json()) as {
        assets?: { name: string; browser_download_url: string }[];
      };
      const installer = release.assets?.find((asset) => /setup.*\.exe$/i.test(asset.name));
      if (installer) target = installer.browser_download_url;
    }
  } catch {
    // Keep the known installer.
  }
  return Response.redirect(target, 302);
}
