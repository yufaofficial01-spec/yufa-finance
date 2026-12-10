'use strict';
const assert = require('node:assert/strict');
const Adapter = require('../cloud/supabase-cloud-adapter.js');

async function main() {
  const calls = [];
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithOAuth: async (input) => {
        calls.push(input);
        return { data: { provider: 'google', url: 'https://accounts.google.com/o/oauth2/auth' }, error: null };
      }
    },
    from: () => ({}),
    rpc: async () => ({ data: null, error: null })
  };
  const adapter = Adapter.create(client);
  const redirectTo = 'https://yufa-finance.yufaofficial01.workers.dev';
  const result = await adapter.signInWithGoogle({ redirectTo });
  assert.deepEqual(calls, [{ provider: 'google', options: { redirectTo } }]);
  assert.equal(result.provider, 'google');

  const failingClient = {
    ...client,
    auth: {
      ...client.auth,
      signInWithOAuth: async () => ({ data: null, error: { message: 'provider disabled' } })
    }
  };
  const failingAdapter = Adapter.create(failingClient);
  await assert.rejects(
    () => failingAdapter.signInWithGoogle({ redirectTo }),
    (error) => error.code === 'GOOGLE_OAUTH_FAILED'
  );
  console.log('google-oauth-adapter: 3 assertions passed');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
