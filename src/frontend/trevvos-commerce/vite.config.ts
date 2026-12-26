import { defineConfig } from 'vite';

// Vite 8 transforms TSX using the React JSX runtime declared in tsconfig.
export default defineConfig(({ mode }) => ({
  server: { host: '127.0.0.1', port: 5174, strictPort: true, cors: false,
    proxy: mode === 'connected' ? {
      '^/api/(identity/auth|commerce)/': {
        target: 'http://127.0.0.1:3000',
        rewrite: path => path.slice(4),
      },
    } : undefined,
  },
}));
