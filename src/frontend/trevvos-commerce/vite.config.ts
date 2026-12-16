import { defineConfig } from 'vite';

// Vite 8 transforms TSX using the React JSX runtime declared in tsconfig.
export default defineConfig({
  server: { host: '127.0.0.1', port: 5174, strictPort: true },
});
