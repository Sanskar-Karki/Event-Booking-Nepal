/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  async redirects() {
    return [{ source: "/explore", destination: "/venues", permanent: true }];
  },
  images: {
    formats: ["image/avif", "image/webp"],
    // 90 is for the pictures of the app, where small text has to stay sharp
    qualities: [75, 90],
    remotePatterns: [{ protocol: "https", hostname: "images.unsplash.com" }],
  },
};
export default nextConfig;
