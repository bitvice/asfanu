/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    outputFileTracingIncludes: {
      '/email-campaigns': ['./public/logo.png', './public/email-campaigns/christmas-2026.jpg'],
      '/email-campaigns/*': ['./public/logo.png'],
    },
    serverActions: {
      bodySizeLimit: '25mb',
    },
  },
};

export default nextConfig;
