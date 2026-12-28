import { NextRequest } from 'next/server';
import { proxyGenerator } from '../../../../lib/generatorProxy';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const body = JSON.parse(raw || '{}') as { job_id?: string; index?: number };
  const jobId = String(body.job_id || '');
  const index = Number(body.index);
  if (!/^[a-f0-9]{32}$/.test(jobId) || !Number.isInteger(index) || index < 1) {
    return Response.json({ error: 'Invalid keyframe' }, { status: 422 });
  }
  return proxyGenerator(req, `/api/generator/jobs/${jobId}/keyframes/${index}/regenerate`, {
    method: 'POST',
    body: raw,
  });
}
