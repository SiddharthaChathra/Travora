import { redirect } from 'next/navigation';

/** Businesses use the same direct messages as everyone else. */
export default function VentureMessagesPage() {
  redirect('/?tab=messages');
}
