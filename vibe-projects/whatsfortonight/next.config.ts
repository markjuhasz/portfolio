import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "img.spoonacular.com", pathname: "/**" },
      { protocol: "https", hostname: "www.themealdb.com", pathname: "/**" },
      { protocol: "https", hostname: "cdn.dummyjson.com", pathname: "/**" },
      {
        protocol: "https",
        hostname: "edamam-product-images.s3.amazonaws.com",
        pathname: "/**",
      },
    ],
  },
  async redirects() {
    return [{ source: "/pantry", destination: "/fridge", permanent: true }];
  },
};

export default nextConfig;
