// The package also works with require() (CommonJS).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const pkg = require('../dist/cjs/index.js');

test('require() gives the client, the default export and the errors', async () => {
  assert.equal(typeof pkg.Dotclone, 'function');
  assert.equal(pkg.default, pkg.Dotclone);
  assert.equal(typeof pkg.NotFoundError, 'function');
  const c = new pkg.Dotclone({
    apiKey: 'sk_live_test_offline',
    fetch: async () => new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }),
  });
  assert.deepEqual(await c.agents.list(), []);
});
