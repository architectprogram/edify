// The Supabase store against a local stand-in for its REST and Storage APIs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mockSupabase } from "./helpers/supabase-mock.mjs";
import { supabaseStore } from "../netlify/functions/lib/supabase-store.mjs";

test("supabase store: records, prefixes, file chunks", async () => {
  const srv = mockSupabase().listen(0);
  await new Promise((r) => srv.once("listening", r));
  process.env.SUPABASE_URL = `http://localhost:${srv.address().port}/`;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "svc";
  try {
    const s = supabaseStore();
    await s.setJSON("clients/abc", { id: "abc", company: "X" });
    await s.setJSON("jobs/abc/j_1", { n: 1 });
    await s.setJSON("jobs/abcd/j2", { n: 2 }); // must not show up under jobs/abc/
    assert.deepEqual(await s.get("clients/abc", { type: "json" }), { id: "abc", company: "X" });
    assert.equal(await s.get("clients/nope", { type: "json" }), null);
    assert.deepEqual((await s.list({ prefix: "jobs/abc/" })).blobs.map((b) => b.key), ["jobs/abc/j_1"]);
    await s.set("files/abc/f1/0", new Uint8Array([1, 2, 3]).buffer);
    await s.set("files/abc/f1/1", new Uint8Array([4]).buffer);
    assert.deepEqual((await s.list({ prefix: "files/abc/f1/" })).blobs.map((b) => b.key), ["files/abc/f1/0", "files/abc/f1/1"]);
    assert.deepEqual([...new Uint8Array(await s.get("files/abc/f1/0", { type: "arrayBuffer" }))], [1, 2, 3]);
    await s.delete("files/abc/f1/0"); await s.delete("files/abc/f1/0"); // missing is fine
    assert.equal(await s.get("files/abc/f1/0", { type: "arrayBuffer" }), null);
    await s.delete("clients/abc");
    assert.equal(await s.get("clients/abc"), null);
  } finally { srv.close(); }
});
