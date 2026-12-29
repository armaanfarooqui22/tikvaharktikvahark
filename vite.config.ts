import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Serves root-level static assets (assets/, about.html, clients.html) in dev
      // and copies them into dist/ on build so the same root layout works on
      // both AI Studio and GitHub Pages without moving files into public/.
      {
        name: 'serve-and-copy-root-site-assets',
        configureServer(server) {
          const rootDir = path.resolve(__dirname);
          const mimeTypes: Record<string, string> = {
            '.html': 'text/html; charset=utf-8',
            '.png': 'image/png',
            '.jpg': 'image/jpeg',
            '.jpeg': 'image/jpeg',
            '.svg': 'image/svg+xml',
            '.webp': 'image/webp',
            '.gif': 'image/gif',
            '.ico': 'image/x-icon',
            '.mp4': 'video/mp4',
            '.webm': 'video/webm',
            '.css': 'text/css; charset=utf-8',
            '.js': 'application/javascript; charset=utf-8',
            '.json': 'application/json; charset=utf-8',
          };
          server.middlewares.use((req, res, next) => {
            const rawUrl = (req.url || '').split('?')[0];
            if (
              rawUrl !== '/about.html' &&
              rawUrl !== '/clients.html' &&
              !rawUrl.startsWith('/assets/')
            ) {
              return next();
            }
            let decoded: string;
            try {
              decoded = decodeURIComponent(rawUrl);
            } catch {
              return next();
            }
            const filePath = path.resolve(rootDir, '.' + decoded);
            if (
              !filePath.startsWith(rootDir + path.sep) ||
              !fs.existsSync(filePath) ||
              fs.statSync(filePath).isDirectory()
            ) {
              return next();
            }
            const ext = path.extname(filePath).toLowerCase();
            const contentType = mimeTypes[ext] || 'application/octet-stream';
            const stat = fs.statSync(filePath);
            const range = req.headers.range;
            if (range && ext === '.mp4') {
              const parts = range.replace(/bytes=/, '').split('-');
              const start = parseInt(parts[0], 10);
              const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
              if (Number.isNaN(start) || Number.isNaN(end) || start > end || end >= stat.size) {
                res.statusCode = 416;
                res.setHeader('Content-Range', `bytes */${stat.size}`);
                return res.end();
              }
              res.statusCode = 206;
              res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
              res.setHeader('Accept-Ranges', 'bytes');
              res.setHeader('Content-Length', end - start + 1);
              res.setHeader('Content-Type', contentType);
              return fs.createReadStream(filePath, {start, end}).pipe(res);
            }
            res.statusCode = 200;
            res.setHeader('Content-Type', contentType);
            res.setHeader('Content-Length', stat.size);
            res.setHeader('Accept-Ranges', 'bytes');
            fs.createReadStream(filePath).pipe(res);
          });
        },
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const rootDir = path.resolve(__dirname);
          const distDir = path.resolve(__dirname, 'dist');
          if (!fs.existsSync(distDir)) {
            return;
          }
          const rootAssets = path.join(rootDir, 'assets');
          const distAssets = path.join(distDir, 'assets');
          if (fs.existsSync(rootAssets)) {
            fs.cpSync(rootAssets, distAssets, {recursive: true, force: true});
          }
          for (const file of ['about.html', 'clients.html']) {
            const srcFile = path.join(rootDir, file);
            if (fs.existsSync(srcFile)) {
              fs.copyFileSync(srcFile, path.join(distDir, file));
            }
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
