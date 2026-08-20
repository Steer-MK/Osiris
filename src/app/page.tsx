'use client';

import dynamic from 'next/dynamic';

const SituationDashboard = dynamic(
  () => import('@/components/situation/SituationDashboard'),
  { ssr: false },
);

export default function Page() {
  return <SituationDashboard />;
}
