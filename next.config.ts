import type { NextConfig } from "next";

const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';
const apiUrl = new URL(configuredApiUrl);
const apiPath = apiUrl.pathname.replace(/\/+$/, '').replace(/\/api$/, '');
const apiDestination = `${apiUrl.origin}${apiPath}/api/:path*`;

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        pathname: '/**'
      },
      {
        protocol: 'https',
        hostname: '**.supabase.co',
        pathname: '/storage/v1/object/public/car-images/**'
      }
    ]
  },
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: apiDestination
      }
    ];
  }
};

export default nextConfig;
