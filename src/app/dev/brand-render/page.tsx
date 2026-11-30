import { notFound } from 'next/navigation';
import BrandRender from './BrandRender';

/** Development-only helper used by scripts/render-logo-icons.mjs. Not available in production. */
export default function BrandRenderPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <BrandRender />;
}
