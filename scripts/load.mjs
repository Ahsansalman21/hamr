import { createServer } from 'vite';

/** Load a TypeScript module from the project without a separate build step. */
export async function withModules(paths, use) {
  const server = await createServer({ server: { middlewareMode: true, watch: null, hmr: false, ws: false }, appType: 'custom', logLevel: 'error' });
  try {
    return await use(...await Promise.all(paths.map((p) => server.ssrLoadModule(p))));
  } finally {
    await server.close();
  }
}
