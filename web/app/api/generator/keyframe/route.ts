import { NextRequest } from 'next/server';
import { proxyGenerator } from '../../../../lib/generatorProxy';

export const dynamic = 'force-dynamic';

export function GET(req: NextRequest) {
  const jobId = req.nextUrl.searchParams.get('job_id') || '';
  const index = req.nextUrl.searchParams.get('index') || '';
  if (!/^[a-f0-9]{32}$/.test(jobId) || !/^[1-4]$/.test(index)) {
    return Response.json({ error: 'Invalid keyframe' }, { status: 422 });
  }
  return proxyGenerator(req, `/api/generator/jobs/${jobId}/keyframes/${index}`, { method: 'GET', body: null });
}
