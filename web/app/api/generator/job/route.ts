import { NextRequest } from 'next/server';
import { proxyGenerator } from '../../../../lib/generatorProxy';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as { job_id?: string };
  const jobId = String(body.job_id || '');
  if (!/^[a-f0-9]{32}$/.test(jobId)) {
    return Response.json({ error: 'Invalid job id' }, { status: 422 });
  }
  return proxyGenerator(req, `/api/generator/jobs/${jobId}`, { method: 'GET', body: null });
}
