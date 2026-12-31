import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';

/** Small pictures the app needs with no connection. */
const EXTRAS = ['/logo.jpg', '/icons/app-192.png', '/icons/badge-96.png'];

/** Not part of the app, so an installed app does not download them ahead of time. */
const WEBSITE = /\/src\/(pages\/(public\/|About|Contact|Privacy|Terms)|components\/public\/)/;
const SAMPLE = /\/src\/(demo|data)\//;

/**
 * Writes dist/sw.js from src/pwa/sw.js, with the names of the files in this
 * build. Every build has new names, so every deployment is a new version.
 */
export const pwa = (): Plugin => {
  let config: ResolvedConfig;
  return {
    name: 'onboad-pwa',
    apply: 'build',
    enforce: 'post',
    configResolved(resolved) {
      config = resolved;
    },
    writeBundle({ dir }, bundle) {
      const folder = dir ?? resolve(config.root, config.build.outDir);
      const api = String(config.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
      const chunks = Object.values(bundle).flatMap((file) => (file.type === 'chunk' ? [file] : []));
      const start = chunks.find((chunk) => chunk.isEntry);
      if (!start) throw new Error('onboad-pwa: this build has no first file');

      const core = new Set([start.fileName, ...start.imports]);
      Object.keys(bundle).forEach((name) => /^assets\/index-.*\.css$/.test(name) && core.add(name));
      const skipped = (ids: string[]) => ids.some((id) => WEBSITE.test(id)) || (api !== '' && ids.some((id) => SAMPLE.test(id)));
      const app = chunks.filter((chunk) => !core.has(chunk.fileName) && !skipped(chunk.moduleIds.map((id) => id.replace(/\\/g, '/')))).map((chunk) => chunk.fileName);
      const styles = Object.keys(bundle).filter((name) => name.endsWith('.css') && !core.has(name));

      const path = (name: string) => `/${name}`;
      const values = {
        entry: path(start.fileName),
        shell: readFileSync(resolve(folder, 'index.html'), 'utf8'),
        core: [...core].map(path),
        app: [...app, ...styles].map(path).sort(),
        extras: EXTRAS,
        api,
      };
      const source = readFileSync(resolve(config.root, 'src/pwa/sw.js'), 'utf8');
      const version = createHash('sha256').update(source).update(JSON.stringify(values));
      EXTRAS.forEach((file) => version.update(readFileSync(resolve(config.root, `public${file}`))));
      writeFileSync(resolve(folder, 'sw.js'), `self.__ONBOAD__ = ${JSON.stringify({ version: version.digest('hex').slice(0, 12), ...values })};\n${source}`);
      config.logger.info(`app: ${values.core.length} files to open it, ${values.app.length} more for the other pages`);
    },
  };
};
