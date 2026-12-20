import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { GUARDS } from "../index.js";
import { GuardRunner, WINNER, readHost, roomGib } from "../live.js";

const MEMINFO = "MemTotal: 126418944 kB\nMemFree: 14680064 kB\nMemAvailable: 8388608 kB\nActive(file): 6291456 kB\nInactive(file): 8388608 kB\nSReclaimable: 3145728 kB\n";
const ZONEINFO = "Node 0, zone DMA\n        min      524288\n        low      900000\nNode 0, zone Normal\n        min      1572864\n";

function fakeHost(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-host-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
  return { proc: path.join(root, "proc"), sys: path.join(root, "sys"), pageKb: 4 };
}

test("room counts reclaimable file cache and subtracts the kernel floor", () => {
  assert.equal(roomGib(MEMINFO, ZONEINFO, 4), 14 + 6 + 8 + 3 - 8);
  assert.equal(roomGib(MEMINFO, ZONEINFO, 64), 14 + 6 + 8 + 3 - 128);
  assert.equal(roomGib(MEMINFO, ZONEINFO, null), null);
  assert.equal(roomGib("MemFree: 1 kB\n", ZONEINFO, 4), null);
  assert.equal(roomGib(MEMINFO, "", 4), null);
});

test("the host reader takes the hottest working zone and reports what it could not read", (t) => {
  const zone = (n) => `sys/class/thermal/thermal_zone${n}/temp`;
  const host = fakeHost(t, { "proc/meminfo": MEMINFO, "proc/zoneinfo": ZONEINFO, [zone(0)]: "61000\n", [zone(1)]: "74500\n", [zone(2)]: "bad\n" });
  assert.deepEqual(readHost(host), { hottestC: 74.5, roomGib: 23, unreadZones: 1 });
  fs.writeFileSync(path.join(host.sys, "class/thermal/thermal_zone2/mode"), "disabled\n");
  assert.equal(readHost(host).unreadZones, 0);
  assert.deepEqual(readHost({ proc: "/nonexistent", sys: "/nonexistent" }), { hottestC: null, roomGib: null, unreadZones: 0 });
});

test("a sensor that cannot be read turns run into unknown, but never hides a pause", () => {
  const verdict = (hottestC) => {
    const runner = new GuardRunner({ now: () => 0, read: () => ({ hottestC, roomGib: 30, unreadZones: 1 }) });
    runner.tick();
    return runner.status().verdict;
  };
  assert.equal(verdict(60), "unknown");
  assert.equal(verdict(96), "pause");
});

test("the winner decides, and every plugin's call is shown", () => {
  let clock = 0;
  let hottestC = 60;
  const runner = new GuardRunner({ now: () => clock, read: () => ({ hottestC, roomGib: 30 }) });
  assert.ok(GUARDS.some((g) => g.id === WINNER));
  assert.equal(runner.status().verdict, "unknown");
  for (; clock < 60; clock++) runner.tick();
  assert.equal(runner.status().verdict, "run");
  hottestC = 91;
  for (; clock < 65; clock++) runner.tick();
  const status = runner.status();
  assert.equal(status.verdict, "pause");
  assert.deepEqual(status.reasons, ["heat"]);
  assert.equal(Object.keys(status.guards).length, GUARDS.length);
});

test("stale, missing and failing readings are unknown", () => {
  let clock = 0;
  const runner = new GuardRunner({ now: () => clock, read: () => ({ hottestC: 60, roomGib: 30 }) });
  runner.tick();
  clock = 6;
  assert.equal(runner.status().verdict, "unknown");
  assert.deepEqual(runner.status().guards, {});
  const broken = new GuardRunner({ now: () => 0, read: () => { throw new Error("gone"); } });
  broken.tick();
  assert.equal(broken.status().verdict, "unknown");
});
