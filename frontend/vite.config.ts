import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Port 5173 is on the API's CORS allowlist.
export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true },
});
