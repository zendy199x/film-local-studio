import assert from "node:assert/strict";
import { test } from "node:test";
import {
    FLUX_PRESET,
    fluxRequirement,
    imagePreset,
} from "../src/flux-image.ts";
const row = {
  engine: FLUX_PRESET,
  cached: true,
  partial: false,
  fits_mac: true,
  worker_installed: true,
  family_installed: true,
};
test("FLUX Standard Q8 exact image preset selected, other engines unchanged", () => {
  assert.equal(imagePreset("flux3"), "flux3_distilled_q8");
  assert.equal(imagePreset("h3image"), "h3image");
});
test("dedicated image status verifies weights and worker, not another variant", () => {
  assert.equal(fluxRequirement({ engines: [row] }).state, "ready");
  assert.equal(
    fluxRequirement({ engines: [{ ...row, engine: "flux3_base_q8" }] }).state,
    "unknown",
  );
  assert.equal(
    fluxRequirement({ engines: [{ ...row, engine: "flux3_distilled_q4" }] })
      .state,
    "unknown",
  );
});
test("incomplete pack and incompatible RAM are not ready", () => {
  for (const patch of [
    { cached: false },
    { partial: true },
    { fits_mac: false },
  ])
    assert.equal(
      fluxRequirement({ engines: [{ ...row, ...patch }] }).state,
      "missing",
    );
  assert.equal(
    fluxRequirement({ engines: [{ engine: FLUX_PRESET, cached: true }] }).state,
    "unknown",
  );
  assert.equal(fluxRequirement(undefined).state, "unknown");
});

test("installed Q8 weights do not become missing solely because runtime needs setup", () => {
  for (const patch of [
    { worker_installed: false },
    { family_installed: false },
    { worker_installed: undefined },
  ]) {
    const r = fluxRequirement({ engines: [{ ...row, ...patch }] });
    assert.equal(r.state, "ready");
    assert.equal(r.displayStatus, "Sẵn sàng");
    assert.match(r.action, /runtime/);
  }
});
test("missing or unverified weights are never promoted by a runtime flag", () => {
  assert.equal(
    fluxRequirement({
      engines: [{ ...row, cached: false, worker_installed: false }],
    }).state,
    "missing",
  );
  assert.equal(
    fluxRequirement({
      engines: [{ ...row, cached: undefined, worker_installed: false }],
    }).state,
    "unknown",
  );
  assert.equal(
    fluxRequirement({
      engines: [{ ...row, fits_mac: false, worker_installed: false }],
    }).state,
    "missing",
  );
});
