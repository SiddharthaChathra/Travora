'use client';

import Link from 'next/link';
import PlannerForm from './PlannerForm';
import s from './trip.module.css';

export default function PlannerShell({ initialDestination = '' }: { initialDestination?: string }) {
  return (
    <main className={s.shell}>
      <Link href="/" className={s.back}>‹ Back to Travora</Link>
      <header>
        <h1 className={s.h1}>Plan a trip</h1>
        <p className={s.lede}>
          A day-by-day plan built from real places, routes and Travora businesses. You can edit every part of it.{' '}
          <Link href="/trips">Your saved trips</Link>
        </p>
      </header>
      <PlannerForm initialDestination={initialDestination} />
    </main>
  );
}
