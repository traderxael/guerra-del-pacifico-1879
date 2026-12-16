import { defineConfig } from 'vite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Workaround para entornos con la carpeta Temp del sistema restringida:
// el binario de esbuild no puede borrar su carpeta temporal en
// AppData\Local\Temp ("Acceso denegado"), lo que rompe `vite build`.
// Redirigimos TEMP/TMP a una carpeta local del proyecto (permisos normales).
// En entornos normales este cambio es inofensivo.
const dirActual = dirname(fileURLToPath(import.meta.url));
const tmpLocal = resolve(dirActual, '.build-tmp');
mkdirSync(tmpLocal, { recursive: true });
process.env.TEMP = tmpLocal;
process.env.TMP = tmpLocal;

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
  },
});