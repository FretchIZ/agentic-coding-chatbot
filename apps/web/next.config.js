/** @type {import('next').NextConfig} */
const deployVersion =
  process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ||
  process.env.NEXT_PUBLIC_DEPLOY_VERSION ||
  'local-dev';

const nextConfig = {
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: true },
  serverExternalPackages: ['@opentelemetry/api'],
  deploymentId: process.env.VERCEL_DEPLOYMENT_ID || undefined,
  env: {
    NEXT_PUBLIC_DEPLOY_VERSION: deployVersion,
  },
  async headers() {
    return [
      {
        source: '/api/:path*',
        headers: [
          { key: 'X-Nesteir-Version', value: deployVersion },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
