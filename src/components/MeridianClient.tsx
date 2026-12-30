'use client';

import dynamic from 'next/dynamic';

const MeridianApp = dynamic(
  () => import('./MeridianApp').then((mod) => mod.MeridianApp),
  {
    ssr: false,
    loading: () => <div className="fixed inset-0 bg-[#090C11]" aria-hidden="true" />,
  },
);

export function MeridianClient() {
  return <MeridianApp />;
}
