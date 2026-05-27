/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['pg', 'ioredis'],
  env: {
    OLLAMA_URL: process.env.OLLAMA_URL || 'http://localhost:11434',
    REDIS_URL: process.env.REDIS_URL || 'redis://localhost:6379',
  },
};

export default nextConfig;
