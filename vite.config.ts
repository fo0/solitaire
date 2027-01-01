import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin, type ResolvedConfig } from 'vite';
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa';

interface PackageJson {
  version: string;
}

function loadVersionAndNotes(rootDir: string): { version: string; notes: string[] } {
  const pkgPath = path.join(rootDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as PackageJson;
  const version = process.env.SOLITAIRE_BUILD_VERSION?.trim() || pkg.version;

  let notes: unknown;
  if (process.env.SOLITAIRE_BUILD_NOTES) {
    notes = JSON.parse(process.env.SOLITAIRE_BUILD_NOTES);
  } else {
    const notesPath = path.join(rootDir, 'release-notes.json');
    const allNotes = JSON.parse(fs.readFileSync(notesPath, 'utf8')) as Record<string, unknown>;
    notes = allNotes[version];
  }

  if (
    !Array.isArray(notes) ||
    notes.length === 0 ||
    !notes.every((item) => typeof item === 'string' && item.trim().length > 0)
  ) {
    throw new Error(
      `Fehlende oder leere Release-Notes in release-notes.json für Version "${version}".`,
    );
  }

  return { version, notes };
}

function versionJsonPlugin(version: string, notes: string[]): Plugin {
  let resolvedConfig: ResolvedConfig;
  const payload = JSON.stringify({ version, notes }, null, 2) + '\n';

  return {
    name: 'solitaire-version-json',
    configResolved(config) {
      resolvedConfig = config;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const urlPath = req.url?.split('?')[0];
        if (urlPath === '/solitaire/version.json' || urlPath === '/version.json') {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(payload);
          return;
        }
        next();
      });
    },
    closeBundle() {
      const outDir = path.resolve(resolvedConfig.root, resolvedConfig.build.outDir);
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'version.json'), payload, 'utf8');
    },
  };
}

const { version: appVersion, notes: appNotes } = loadVersionAndNotes(process.cwd());

const manifestConfig = {
  id: '/solitaire/',
  name: 'Klondike Solitaire',
  short_name: 'Solitaire',
  description: 'Klassisches Klondike Solitaire — offline spielbar.',
  lang: 'de',
  start_url: '/solitaire/',
  scope: '/solitaire/',
  display: 'standalone',
  background_color: '#14422c',
  theme_color: '#14422c',
  launch_handler: {
    client_mode: 'focus-existing',
  },
  icons: [
    {
      src: '/solitaire/icons/icon-192.png',
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/solitaire/icons/icon-512.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: '/solitaire/icons/icon-512-maskable.png',
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
} as Partial<ManifestOptions>;

export default defineConfig({
  base: '/solitaire/',
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifest: manifestConfig,
      workbox: {
        cacheId: 'solitaire',
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,webmanifest}'],
        globIgnores: ['**/version.json'],
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/version\.json$/],
      },
    }),
    versionJsonPlugin(appVersion, appNotes),
  ],
});
