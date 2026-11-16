import { NextResponse } from 'next/server';

// Placeholder until the AI trip planner phase replaces destination data with
// real sources. The planner UI falls back to its built-in data on 404.
export async function GET() {
  return NextResponse.json(
    { success: false, error: 'NOT_FOUND', message: 'Destination data is not available yet.' },
    { status: 404 },
  );
}
