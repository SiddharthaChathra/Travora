import type { Metadata } from 'next';
import PlannerShell from '@/components/trip/PlannerShell';

export const metadata: Metadata = { title: 'Plan a trip · Travora' };

/** /trip-planner/<name> starts the planner with that destination typed into the search. */
export default async function TripPlannerForDestination({ params }: { params: Promise<{ destination: string }> }) {
  const { destination } = await params;
  let name = '';
  try {
    name = decodeURIComponent(destination).replace(/[-_]+/g, ' ').slice(0, 80);
  } catch {
    name = '';
  }
  return <PlannerShell initialDestination={name} />;
}
