import { NextRequest } from 'next/server';
import { proxyGenerator } from '../../../../lib/generatorProxy';

export const dynamic = 'force-dynamic';

export function POST(req: NextRequest) {
  return proxyGenerator(req, '/api/generator/batches');
}
