import type { Metadata } from 'next';
import TripLoader from '@/components/trip/TripLoader';

export const metadata: Metadata = { title: 'Shared trip · Travora', robots: { index: false, follow: false } };

export default async function SharedTripPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <TripLoader source={{ kind: 'shared', token }} />;
}
