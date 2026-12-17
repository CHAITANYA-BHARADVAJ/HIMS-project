import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const VIRTUAL_ADAPTER_REGEX =
  /virtualbox|vbox|vmware|hyper-v|wsl|vethernet|docker|loopback|tailscale|zerotier|hamachi/i;

function detectLocalLanOrigin(port) {
  try {
    const interfaces = os.networkInterfaces();
    const candidates = [];

    for (const [name, addrs] of Object.entries(interfaces)) {
      if (!Array.isArray(addrs) || VIRTUAL_ADAPTER_REGEX.test(name)) continue;
      for (const addr of addrs) {
        if (addr.family !== 'IPv4' || addr.internal) continue;
        // Skip VirtualBox Host-Only default subnet and link-local addresses
        if (addr.address.startsWith('169.254.') || addr.address.startsWith('192.168.56.')) {
          continue;
        }
        const priority = /wi-?fi|wlan/i.test(name) ? 0 : /ethernet/i.test(name) ? 1 : 2;
        candidates.push({ address: addr.address, priority });
      }
    }

    candidates.sort((a, b) => a.priority - b.priority);
    if (candidates.length > 0) {
      return `http://${candidates[0].address}:${port}`;
    }
  } catch {
    // Ignore interface detection issues
  }
  return '';
}

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, __dirname, '');
  // The HIMS API occupies port 3000 during local development.
  const port = 3001;
  const rawBackend = String(env.VITE_API_URL || 'https://3.111.31.60.nip.io').replace(/\/+$/, '');
  const targetBackend = rawBackend.endsWith('/api') ? rawBackend.slice(0, -4) : rawBackend;
  const devLanOrigin = command === 'serve' ? detectLocalLanOrigin(port) : '';
  if (command === 'serve' && devLanOrigin) {
    process.env.VITE_DEV_LAN_ORIGIN = devLanOrigin;
  } else {
    delete process.env.VITE_DEV_LAN_ORIGIN;
  }

  const allowedHosts = [];
  if (env.VITE_PUBLIC_APP_URL) {
    try {
      allowedHosts.push(new URL(env.VITE_PUBLIC_APP_URL).hostname);
    } catch {
      // Ignore malformed optional URL
    }
  }

  return {
    plugins: [react()],
    server: {
      port,
      strictPort: true,
      host: true,
      ...(allowedHosts.length > 0 ? { allowedHosts } : {}),
      proxy: {
        '/api': {
          target: targetBackend,
          changeOrigin: true,
          secure: false,
        },
        '/health': {
          target: targetBackend,
          changeOrigin: true,
          secure: false,
        },
      },
    },
  };
});
