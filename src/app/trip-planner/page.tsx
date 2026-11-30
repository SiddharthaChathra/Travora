import type { Metadata } from 'next';
import PlannerShell from '@/components/trip/PlannerShell';

export const metadata: Metadata = { title: 'Plan a trip · Travora' };

export default function TripPlannerPage() {
  return <PlannerShell />;
}
