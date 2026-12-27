import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Account & Billing',
  description: 'Manage your CLIPEX account settings, exports, and billing history.',
  robots: { index: false, follow: false },
};

export default function AccountBillingLayout({ children }: { children: React.ReactNode }) {
  return children;
}
