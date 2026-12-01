import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf-8'));
const appVersion: string = pkg.version && pkg.version !== '0.0.0' ? pkg.version : '1.0.0';

function versionManifestPlugin(buildId: string) {
  return {
    name: 'internpulse-version-manifest',
    writeBundle(options: { dir?: string }) {
      const outDir = options.dir || path.resolve(__dirname, 'dist');
      const manifest = {
        version: appVersion,
        buildId,
        releasedAt: new Date().toISOString(),
      };
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'version.json'), JSON.stringify(manifest, null, 2));
    },
  };
}

export default defineConfig(() => {
  const buildId = Date.now().toString();
  return {
    plugins: [react(), tailwindcss(), versionManifestPlugin(buildId)],
    define: {
      __APP_VERSION__: JSON.stringify(appVersion),
      __APP_BUILD_ID__: JSON.stringify(buildId),
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-react': ['react', 'react-dom'],
            'vendor-leaflet': ['leaflet'],
            'vendor-xlsx': ['xlsx'],
            'vendor-icons': ['lucide-react'],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      proxy: {
        '/api': 'http://localhost:3001',
        '/livez': 'http://localhost:3001',
      },
      watch:
        process.env.DISABLE_HMR === 'true'
          ? null
          : {
              ignored: [
                '**/build/**',
                '**/.dart_tool/**',
                '**/android/**',
                '**/ios/**',
                '**/lib/**',
                '**/test/**',
                '**/dist/**',
                '**/backups/**',
              ],
            },
    },
  };
});
