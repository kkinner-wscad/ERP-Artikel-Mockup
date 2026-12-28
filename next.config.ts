import type { NextConfig } from 'next';

const nextConfig: NextConfig = process.env.ERP_MOCKUP_PORTABLE === '1' ? { output: 'standalone' } : {};

export default nextConfig;
