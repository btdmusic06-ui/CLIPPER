import { NextResponse } from 'next/server';
import { HOSTED_BYOK_BLOCKED_PAYLOAD, HOSTED_BYOK_NO_CACHE_HEADERS } from '../../../../lib/hostedCloudAi';

export const dynamic = 'force-dynamic';

function blocked() {
  return NextResponse.json(HOSTED_BYOK_BLOCKED_PAYLOAD, {
    status: 501,
    headers: HOSTED_BYOK_NO_CACHE_HEADERS,
  });
}

export {
  blocked as GET,
  blocked as POST,
  blocked as PUT,
  blocked as PATCH,
  blocked as DELETE,
  blocked as OPTIONS,
  blocked as HEAD,
};
