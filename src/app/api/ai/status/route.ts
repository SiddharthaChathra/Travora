import { ok, route } from '@/lib/server/http';
import { aiEnabled } from '@/lib/server/ai';

/** Lets the UI hide AI buttons when no AI key is configured. */
export const GET = route(async () => ok({ enabled: aiEnabled() }));
