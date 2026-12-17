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
  // QuestCraft never uses next/image: every sprite and tile is served as-is
  // from /public and drawn by Phaser. Turning optimisation off closes the
  // /_next/image endpoint, and with it the whole image-optimizer advisory
  // class (SVG/TIFF/PNG decoding in sharp). docs/SECURITY.md.
  images: { unoptimized: true },
  experimental: {
    serverActions: {
      // Default is 1 MB. The largest legitimate Server Action payload is a
      // quest turn-in at the contract's ceiling: 20 criteria x 200 chars,
      // which is at most ~25 KB even if every char were JSON-escaped to 6
      // bytes (realistically ~4 KB). Forms (sign-in, sign-up, character) are
      // under 2 KB including multipart framing and React's action-state
      // encoding. 64 KB keeps ~2.5x headroom over that worst case and is 16x
      // below the default. docs/SECURITY.md.
      bodySizeLimit: "64kb",
    },
  },
};

export default nextConfig;
