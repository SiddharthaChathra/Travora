import type { Metadata } from 'next';
import TripLoader from '@/components/trip/TripLoader';

export const metadata: Metadata = { title: 'Trip · Travora', robots: { index: false } };

export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TripLoader source={{ kind: 'own', id }} />;
}
