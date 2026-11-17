import path from "path";
import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
// Direct storage hostname used for resumable (TUS) uploads.
const supabaseStorageUrl = supabaseUrl.replace(/\.supabase\.co$/, ".storage.supabase.co");

// Hosts the browser is allowed to talk to. Keep in sync with real usage;
// a blocked request shows up as a CSP violation in the browser console.
const contentSecurityPolicy = [
  "default-src 'self'",
  // Next.js injects inline bootstrap scripts; nonce-based CSP is a follow-up (docs/SECURITY.md).
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  `img-src 'self' data: blob: ${supabaseUrl} https://images.unsplash.com https://api.dicebear.com https://flagcdn.com https://server.arcgisonline.com https://ibasemaps-api.arcgis.com https://tile.openstreetmap.org https://tiles.openfreemap.org`,
  `media-src 'self' blob: ${supabaseUrl} https://assets.mixkit.co`,
  `connect-src 'self' ${supabaseUrl} ${supabaseStorageUrl} https://router.project-osrm.org https://ipapi.co https://open.er-api.com https://tiles.openfreemap.org${isDev ? " ws: wss:" : ""}`,
  // MapLibre (vector map tiles) decodes tiles in blob: web workers.
  "worker-src 'self' blob:",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(self), payment=()" },
  ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]),
];

// OneDrive sync can delete or lock Turbopack's on-disk cache files mid-session,
// which crashes the dev server ("Failed to restore task data (corrupted database)").
// Inside a OneDrive folder, compile from memory instead.
const inSyncedFolder = __dirname
  .split(path.sep)
  .some((segment) => segment.toLowerCase().startsWith("onedrive"));

const nextConfig: NextConfig = {
  // A stray package-lock.json in the user's home folder made Next pick the wrong workspace root.
  turbopack: { root: path.resolve(__dirname) },
  experimental: { turbopackFileSystemCacheForDev: !inSyncedFolder },
  poweredByHeader: false,
  // Dev only: lets a phone on the same Wi-Fi open the dev server (http://<this PC's IP>:3100).
  // Covers home routers and phone hotspots (Android 192.168.x.x, iPhone 172.20.10.x).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*"],
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
