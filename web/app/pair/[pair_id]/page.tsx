import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PhonePairApproval } from '../../components/PhonePairApproval';
import { isPairId } from '../../lib/qrSignIn';

export const metadata: Metadata = {
  title: 'Approve sign-in | CLIPEX',
  description: 'Review and approve a one-time CLIPEX browser sign-in.',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};
export const dynamic = 'force-dynamic';

export default async function PairPage({ params }: { params: Promise<{ pair_id: string }> }) {
  const { pair_id } = await params;
  if (!isPairId(pair_id)) notFound();
  return <PhonePairApproval pairId={pair_id} />;
}
