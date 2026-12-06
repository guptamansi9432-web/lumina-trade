const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  experimental: { serverActions: { bodySizeLimit: '3mb' } },
}
export default nextConfig
