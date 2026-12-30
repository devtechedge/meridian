import type {NextConfig} from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },
  // `standalone` is for local/self-hosted builds; Vercel builds its own serverless output.
  ...(process.env.VERCEL ? {} : {output: 'standalone' as const}),
};

export default nextConfig;
