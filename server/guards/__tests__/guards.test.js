import assert from "node:assert/strict";
import test from "node:test";
import { createGuard } from "../guard.js";
import { GUARDS } from "../index.js";

const ROOMY = 30;
const flicker = (i) => ((i * 7919) % 7) - 3;
function drive(guard, temps, { from = 0, roomGib = ROOMY } = {}) {
  return temps.map((hottestC, i) => guard.update({ t: from + i, hottestC, roomGib }).verdict);
}
const fill = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test("there are at least ten plugins with distinct ids and a stated reason", () => {
  assert.ok(GUARDS.length >= 10);
  assert.equal(new Set(GUARDS.map((g) => g.id)).size, GUARDS.length);
  for (const g of GUARDS) assert.ok(g.name && g.why);
});

for (const plugin of GUARDS) {
  test(`${plugin.id}: a cool, flickering Spark is never paused`, () => {
    assert.deepEqual(new Set(drive(createGuard(plugin), fill(900, (i) => 60 + flicker(i)))), new Set(["run"]));
  });
  test(`${plugin.id}: pauses before a steady climb reaches the stop level, then lets work resume`, () => {
    const guard = createGuard(plugin);
    const climb = drive(guard, fill(135, (i) => 60 + 0.26 * i));
    assert.ok(climb.includes("pause"), "never paused during the climb to 95 C");
    assert.equal(climb.at(-1), "pause");
    assert.equal(drive(guard, fill(900, () => 60), { from: 135 }).at(-1), "run");
  });
  test(`${plugin.id}: pauses as memory runs out`, () => {
    const guard = createGuard(plugin);
    const verdicts = fill(220, (i) => guard.update({ t: i, hottestC: 55, roomGib: 30 - 0.1 * i }));
    assert.equal(verdicts.at(-1).verdict, "pause");
    assert.deepEqual(verdicts.at(-1).reasons, ["memory"]);
  });
  test(`${plugin.id}: a missing reading is unknown, never healthy`, () => {
    const guard = createGuard(plugin);
    assert.equal(guard.update({ t: 0, hottestC: null, roomGib: ROOMY }).verdict, "unknown");
    assert.equal(guard.update({ t: 1, hottestC: 60, roomGib: Number.NaN }).verdict, "unknown");
  });
  test(`${plugin.id}: two guards share no state, and a long gap clears old readings`, () => {
    const hot = createGuard(plugin);
    const cool = createGuard(plugin);
    drive(hot, fill(60, () => 92));
    assert.equal(cool.update({ t: 60, hottestC: 60, roomGib: ROOMY }).verdict, "run");
    assert.equal(hot.update({ t: 600, hottestC: 60, roomGib: ROOMY }).verdict, "run");
  });
}
