const test = require('node:test');
const assert = require('node:assert/strict');
const router = require('../routes/authRoutes');

test('Google config exposes only a public client ID and uses the server ID first', t => {
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = { ...original, GOOGLE_CLIENT_ID: '', VITE_GOOGLE_CLIENT_ID: '' };
  const route = router.stack.find(r => r.route?.path === '/google/config');
  let result;
  const read = () => {
    route.route.stack[0].handle({}, { json: data => { result = data; } });
    return result;
  };
  assert.deepEqual(read(), { clientId: '' });
  process.env.VITE_GOOGLE_CLIENT_ID = '123-web.apps.googleusercontent.com';
  assert.deepEqual(read(), { clientId: process.env.VITE_GOOGLE_CLIENT_ID });
  process.env.GOOGLE_CLIENT_ID = ' 456-login.apps.googleusercontent.com ';
  assert.deepEqual(read(), { clientId: '456-login.apps.googleusercontent.com' });
  process.env.GOOGLE_CLIENT_ID = 'not-a-client-id';
  assert.deepEqual(read(), { clientId: '' });
});
