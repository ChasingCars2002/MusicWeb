import test from "node:test";
import assert from "node:assert/strict";
import { supabaseConfig } from "../lib/supabase-config.mjs";
import { checkSupabase } from "./check-supabase.mjs";

const url = "https://example.supabase.co";
const env = {
  NEXT_PUBLIC_SUPABASE_URL: url + "/",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test",
};

test("local mode works without credentials and browser config rejects secret keys", () => {
  assert.equal(supabaseConfig({ NEXT_PUBLIC_SUPABASE_URL: url }), undefined);
  assert.throws(() => supabaseConfig({ ...env, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_test" }));
  assert.throws(() => supabaseConfig({ ...env, NEXT_PUBLIC_SUPABASE_URL: url + ".example.org" }));
});

test("invalid Auth key stops the check before accessing profiles", async () => {
  await assert.rejects(checkSupabase(env, [], async (path) => {
    assert.equal(path, url + "/auth/v1/settings");
    return new Response(null, { status: 401 });
  }), /Auth settings request failed/);
});

for (const status of [200, 401, 403, 404]) {
  test("read-only profile probe handles HTTP " + status, async () => {
    const result = checkSupabase(env, [], async (path, options) => {
      assert.equal(options.headers.apikey, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
      if (path === url + "/auth/v1/settings") {
        assert.equal(options.method, "GET");
        return Response.json({ external: { email: true } });
      }
      assert.equal(options.method, "HEAD");
      assert.equal(path, url + "/rest/v1/offshuffle_profiles?select=user_id,profile,updated_at&limit=0");
      return new Response(null, { status });
    });
    if (status === 200) await assert.rejects(result, /Review grants/);
    else if (status === 404) await assert.rejects(result, /Profiles unavailable/);
    else assert.match(await result, /Signed-in access remains unverified/);
  });
}
