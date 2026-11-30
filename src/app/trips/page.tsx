import type { Metadata } from 'next';
import TripList from '@/components/trip/TripList';

export const metadata: Metadata = { title: 'Your trips · Travora' };

export default function TripsPage() {
  return <TripList />;
}
