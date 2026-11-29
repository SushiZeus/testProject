import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

test('Vite serves the local account API', async () => {
  const server = await createServer({
    configFile: new URL('../vite.config.ts', import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/, ''),
    server: { host: '127.0.0.1', port: 0 },
    logLevel: 'error',
  });
  try {
    await server.listen();
    const address = server.httpServer.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/accounts/session`);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'Sign in required' });
  } finally {
    await server.close();
  }
});
