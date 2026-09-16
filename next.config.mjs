/**
 * Plain ESM rather than next.config.ts: the production image installs runtime
 * dependencies only, and `next start` needs the TypeScript package to load a
 * .ts config.
 *
 * @type {import("next").NextConfig}
 */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Lint is its own CI step: `npm run lint` also runs the palette check, which
  // `next build`'s built-in lint would not.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
