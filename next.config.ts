import os from 'node:os';
import type { NextConfig } from 'next';

function getAllowedDevOrigins(): string[] {
  const origins = new Set<string>([
    'localhost',
    '127.0.0.1',
    '*.*.*.*',
    '*.local',
    '**.local',
    '**.ngrok-free.app',
    '**.ngrok-free.dev',
    '**.ngrok.io',
    '**.trycloudflare.com',
    '**.loca.lt',
  ]);

  const host = os.hostname();
  if (host) {
    origins.add(host);
    origins.add(`${host}.local`);
  }

  const nets = os.networkInterfaces();
  for (const iface of Object.values(nets)) {
    for (const entry of iface ?? []) {
      if (entry.address && !entry.internal) {
        origins.add(entry.address);
      }
    }
  }

  return Array.from(origins);
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: getAllowedDevOrigins(),
};

export default nextConfig;
