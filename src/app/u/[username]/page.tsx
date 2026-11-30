import type { Metadata } from 'next';
import { Suspense } from 'react';
import ProfileView from './ProfileView';

type Props = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { username } = await params;
  const name = decodeURIComponent(username).replace(/^@/, '');
  return { title: `@${name} · Travora` };
}

/** Shareable public profile: travora.app/u/<username>. */
export default async function ProfilePage({ params }: Props) {
  const { username } = await params;
  return (
    <Suspense>
      <ProfileView username={decodeURIComponent(username).replace(/^@/, '').toLowerCase()} />
    </Suspense>
  );
}
