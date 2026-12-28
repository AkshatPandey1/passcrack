import test from "node:test";
import assert from "node:assert/strict";
import { check } from "../lib/hibp";
test("only a prefix leaves and zero-count padding is discarded", async (t) => {
  const controller = new AbortController();
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.equal(url, "https://api.pwnedpasswords.com/range/5BAA6");
      assert.deepEqual(options, {
        signal: controller.signal,
        headers: { "Add-Padding": "true" },
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
        redirect: "error",
      });
      return new Response(
        "1E4C9B93F3F0682250B6CF8331B7EE68FD8:12\r\n" + "0".repeat(35) + ":0",
      );
    },
  );
  assert.deepEqual(await check("password", controller.signal, () => {}), {
    prefix: "5BAA6",
    count: 12,
    total: 1,
  });
  controller.abort();
  await assert.rejects(check("password", controller.signal, () => {}));
  assert.equal(mock.mock.callCount(), 1);
});
