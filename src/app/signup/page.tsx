import { Suspense } from 'react';
import type { Metadata } from 'next';
import SignupWizard from './SignupWizard';

export const metadata: Metadata = {
  title: 'Create your account · Travora',
  description: 'Join Travora as a traveller, creator, travel agency, hotel or restaurant.',
};

export default function SignupPage() {
  // SignupWizard reads ?add=1 (adding a second account), which needs a Suspense boundary.
  return (
    <Suspense>
      <SignupWizard />
    </Suspense>
  );
}
