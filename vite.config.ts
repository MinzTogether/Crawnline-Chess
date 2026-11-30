import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

const ROOT_DIR = import.meta.dirname;
const REQUIRED_STOCKFISH_FILES = ['stockfish.wasm.js', 'stockfish.wasm', 'stockfish.js'] as const;

export default defineConfig(({command}) => {
  if (command === 'build' && process.env.NODE_ENV !== 'production') {
    process.env.NODE_ENV = 'production';
  }

  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'verify-production-runtime-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const distStockfishDir = path.resolve(distDir, 'stockfish');
          const pkgStockfishDir = path.resolve(ROOT_DIR, 'node_modules/stockfish.js');

          fs.mkdirSync(distStockfishDir, {recursive: true});
          for (const filename of REQUIRED_STOCKFISH_FILES) {
            const target = path.resolve(distStockfishDir, filename);
            if (!fs.existsSync(target) || fs.statSync(target).size === 0) {
              const fallback = path.resolve(pkgStockfishDir, filename);
              if (fs.existsSync(fallback)) {
                fs.copyFileSync(fallback, target);
              } else {
                throw new Error(`Missing required Stockfish production asset: ${filename}`);
              }
            }
          }

          const distPiecesDir = path.resolve(distDir, 'assets/pieces/default');
          for (const color of ['w', 'b'] as const) {
            for (const piece of ['k', 'q', 'r', 'b', 'n', 'p'] as const) {
              const sprite = path.resolve(distPiecesDir, `${color}${piece}.png`);
              if (!fs.existsSync(sprite) || fs.statSync(sprite).size === 0) {
                throw new Error(`Missing required piece sprite in production build: ${color}${piece}.png`);
              }
            }
          }
        },
      },
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-chess',
                test: /node_modules[\\/]chess\.js[\\/]/,
                priority: 20,
              },
              {
                name: 'vendor-icons',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 20,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(ROOT_DIR, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
