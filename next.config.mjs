/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Cermin data usaha dapat mencapai beberapa MB (batas aman Vercel 4,5 MB).
    serverActions: { bodySizeLimit: '4mb' },
  },
  eslint: {
    // Prevent unescaped quote lints from failing production build on Vercel
    ignoreDuringBuilds: true,
  },
  async rewrites() {
    const businessCheckUrl =
      process.env.BUSINESS_CHECK_URL || 'https://pilin-business-check.vercel.app';

    return [
      {
        source: '/',
        has: [
          {
            type: 'host',
            value: 'www.pilin.id',
          },
        ],
        destination: '/about',
      },
      {
        source: '/check',
        destination: `${businessCheckUrl}/check`,
      },
      {
        source: '/check/:path*',
        destination: `${businessCheckUrl}/check/:path*`,
      },
    ];
  },
};

export default nextConfig;
