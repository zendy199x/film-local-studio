import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { validate } from "../src/contracts.ts";
import { withExecution } from "../src/execution-profile.ts";
import { Phosphene } from "../src/phosphene.ts";
import {
    inspectRequirements,
    modelRequirements,
    readiness,
} from "../src/preflight.ts";
const b = validate(
  JSON.parse(
    readFileSync(
      new URL("../examples/studio-demo.json", import.meta.url),
      "utf8",
    ),
  ),
);
test("same Phosphene client refreshes live model availability after download, without a restart", async () => {
  let ready = false,
    workerReady = true,
    requests = 0;
  const server = createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/agents/info") {
      requests++;
      res.end(
        JSON.stringify({
          app: "phosphene",
          engines: {
            h3: { available: true },
            ltx: { available: ready },
            flux3: { available: ready },
            speech: { available: ready },
          },
        }),
      );
    } else if (req.url === "/image/engine_status")
      res.end(
        JSON.stringify({
          engines: [
            {
              engine: "flux3_distilled_q8",
              cached: ready,
              partial: !ready,
              fits_mac: true,
              worker_installed: workerReady,
              family_installed: workerReady,
            },
          ],
        }),
      );
    else if (req.url === "/status")
      res.end(
        JSON.stringify({
          app_models: { locked: !ready, done_bytes: 50, total_bytes: 100 },
          q8_available: ready,
          h3: { video_to_audio: true, audio_drive: true, keyframes: true },
        }),
      );
    else {
      res.statusCode = 404;
      res.end("{}");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const ph = new Phosphene(
      "http://127.0.0.1:" + (server.address() as AddressInfo).port,
      { engines: { ltx: { available: false } } },
    );
    await withExecution({ provider: "phosphene", comfy: false }, async () => {
      const a = await inspectRequirements(b, ph, true);
      assert.equal(a.find((r) => r.name === "LTX-2.5")?.state, "missing");
      assert.equal(a.find((r) => r.name === "Model download")?.progress, 50);
      assert.equal(readiness(a).blocked, true);
      ready = true;
      const c = await inspectRequirements(b, ph, true);
      assert.equal(c.find((r) => r.name === "LTX-2.5")?.state, "ready");
      assert.equal(c.find((r) => r.name === "FLUX 3 [klein]")?.state, "ready");
      assert.equal(c.find((r) => r.name === "Qwen3-TTS")?.state, "ready");
      assert.equal(
        c.some((r) => r.name === "Model download"),
        false,
      );
      assert.equal(
        modelRequirements({ ...b, quality: "high" }, ph.info, {
          q8_available: true,
        }).find((r) => r.name === "LTX High (Q8)")?.state,
        "ready",
      );
      assert.equal(readiness(c).blocked, false);
      assert.equal(requests, 2);
      workerReady = false;
      const d = await inspectRequirements(b, ph, true);
      assert.equal(
        d.find((r) => r.name === "FLUX 3 [klein]")?.displayStatus,
        "Sẵn sàng",
      );
      assert.equal(readiness(d).blocked, false);
      assert.equal(readiness(d).unknown.includes("FLUX 3 [klein]"), false);
    });
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
test("runtime busy and restarting are not ready, unknown packs are not promoted to ready", () => {
  for (const status of [
    { gpu: { busy: true } },
    { engine_restart: { restarting: true } },
    { paused: true },
    { hold: { scope: "all" } },
  ]) {
    const rows = modelRequirements(b, { engines: {} }, status);
    assert.equal(
      rows.find((r) => r.name === "Phosphene runtime / queue")?.state,
      "waiting",
    );
    assert.equal(readiness(rows).blocked, true);
  }
  const rows = modelRequirements(
    { ...b, quality: "high" },
    { engines: { ltx: { available: true } } },
    { base_available: false },
  );
  assert.equal(rows.find((r) => r.name === "LTX-2.5")?.state, "missing");
  assert.equal(rows.find((r) => r.name === "LTX High (Q8)")?.state, "unknown");
});

test("background download alone does not block ready packs; missing required pack and busy GPU do block", () => {
  const info = {
    engines: {
      h3: { available: true },
      ltx: { available: true },
      flux3: { available: true },
      speech: { available: true },
    },
  };
  const status = {
    app_models: { locked: true, done_bytes: 40, total_bytes: 100 },
    q8_available: true,
    h3: { video_to_audio: true, audio_drive: true, keyframes: true },
  };
  const rows = modelRequirements(b, info, status);
  assert.equal(readiness(rows).blocked, false);
  assert.equal(rows.find((r) => r.name === "Model download")?.progress, 40);
  assert.equal(
    readiness(
      modelRequirements(
        b,
        { engines: { ...info.engines, ltx: { available: false } } },
        status,
      ),
    ).blocked,
    true,
  );
  assert.equal(
    readiness(modelRequirements(b, info, { ...status, gpu: { busy: true } }))
      .blocked,
    true,
  );
});
test("runner idle permits download-only status, but rejects real GPU work", async () => {
  const ph = new Phosphene("http://127.0.0.1:8198", {});
  let status: any = { app_models: { locked: true } };
  ph.status = async () => status;
  await ph.idle();
  status = { ...status, gpu: { busy: true } };
  await assert.rejects(() => ph.idle(), /busy/);
});
