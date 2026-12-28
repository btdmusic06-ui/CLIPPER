import { NextResponse, type NextRequest } from 'next/server';
import { isNoncanonicalMcpPath, isRetiredCreatorPath, retiredCreatorResponse } from './lib/retiredCreator';

export function middleware(req: NextRequest) {
  const pathname = req.nextUrl.pathname;
  if (isRetiredCreatorPath(pathname) || isNoncanonicalMcpPath(pathname)) return retiredCreatorResponse();
  return NextResponse.next();
}

// Broad match is intentional: encoded namespaces must not bypass the generic API rewrite.
export const config = { matcher: '/:path*' };
