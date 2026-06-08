import { defineConfig, externalizeDepsPlugin } from 'electron-vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  main: {
    // Bundle the workspace engine into the main process so packaging doesn't
    // depend on workspace symlinks; keep electron + node builtins external.
    plugins: [externalizeDepsPlugin({ exclude: ['@obsync/engine'] })],
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
  },
  renderer: {
    plugins: [react()],
  },
});
