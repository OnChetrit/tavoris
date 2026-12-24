import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/parse.mjs";

const env = { OPENAI_API_KEY: "test-only", IMPORT_CODE: "test-only-not-a-real-access-code" };
const body = { today: "2026-12-24", lines: ["12/12 8 שעות"] };
const call = (data = body, code = env.IMPORT_CODE, origin = "https://onchetrit.github.io") =>
  worker.fetch(new Request("https://example.org/", {
    method: "POST", headers: { Origin: origin, Authorization: "Bearer " + code },
    body: JSON.stringify(data)
  }), env);

test("rejects unauthorized or oversized requests before calling the model", async t => {
  const upstream = t.mock.method(globalThis, "fetch", () => { throw new Error("unexpected call"); });
  assert.equal((await call(body, "")).status, 401);
  assert.equal((await call(body, env.IMPORT_CODE, "https://example.org")).status, 403);
  assert.equal((await call({ ...body, lines: ["x".repeat(501)] })).status, 400);
  assert.equal(upstream.mock.callCount(), 0);
});

test("uses strict structured output, discards extra provider data and rejects missing rows", async t => {
  const rows = [{ line: 0, date: "2026-12-12", start: "", end: "", totalMinutes: 480, location: "", needsReview: false }];
  const mock = t.mock.method(globalThis, "fetch", async () => Response.json({
    status: "completed", output: [{ type: "message", content: [
      { type: "output_text", text: JSON.stringify({ rows }) }
    ] }]
  }));
  assert.deepEqual(await (await call()).json(), { rows });
  const [, options] = mock.mock.calls[0].arguments;
  const payload = JSON.parse(options.body);
  assert.equal(payload.store, false);
  assert.equal(payload.text.format.strict, true);
  assert.deepEqual(JSON.parse(payload.input), body.lines);
  assert.ok(!options.body.includes(env.IMPORT_CODE));
  rows.length = 0;
  assert.equal((await call()).status, 502);
});
