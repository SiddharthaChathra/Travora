import type { Metadata } from 'next';
import { Suspense } from 'react';
import Leaderboard from './Leaderboard';

export const metadata: Metadata = {
  title: 'Top travel businesses · Travora',
  description: 'Verified agencies, stays and restaurants ranked by traveller reviews and responsiveness.',
};

export default function BusinessesPage() {
  return (
    <Suspense>
      <Leaderboard />
    </Suspense>
  );
}
