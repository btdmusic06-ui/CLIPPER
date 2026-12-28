import { FALLBACK_RELEASE, getLatestRelease, isAllowedReleaseUrl } from '../../../lib/latestRelease';

// The one address every Download button uses. It resolves the newest installer from the
// rate-limit-free GitHub Releases latest.yml feed (with GitHub API and verified v1.0.33 fallback),
// so publishing a new Windows release needs no change to the website.
export const dynamic = 'force-dynamic';

export async function GET() {
  const release = await getLatestRelease({ includeApiDetails: false });
  const target = isAllowedReleaseUrl(release.setupUrl)
    ? release.setupUrl
    : FALLBACK_RELEASE.setupUrl;

  return new Response(null, {
    status: 302,
    headers: {
      Location: target,
      'X-Robots-Tag': 'noindex',
    },
  });
}
