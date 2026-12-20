/**
 * Runs every guard plugin on this host's live readings. Only WINNER decides;
 * the others run beside it so their calls can be compared on real load.
 * Answers GET /api/guard, which the model queue asks before each call.
 */
import fs from "node:fs";
import path from "node:path";
import { createGuard } from "./guard.js";
import { GUARDS } from "./index.js";

/** Most caught in scripts/guard-bakeoff.mjs, including on danger shapes it was not trained on. */
export const WINNER = "learned";
const EVERY_MS = 1000;
/** Older than this, a verdict says nothing about now. */
const STALE_S = 5;

/** Sparks run 4 KB or 64 KB page kernels, and zoneinfo counts pages. A container shares the host's kernel. */
export function kernelPageKb() {
  try {
    return Number(fs.readFileSync("/proc/self/smaps", "utf8").match(/^KernelPageSize:\s+(\d+) kB/m)[1]);
  } catch {
    return null;
  }
}
const PAGE_KB = kernelPageKb();

/** Free plus reclaimable file memory above the kernel's floor. MemAvailable understates it on a Spark. */
export function roomGib(meminfo, zoneinfo, pageKb) {
  const kb = (name) => Number(meminfo.match(new RegExp(`^${name}:\\s+(\\d+)`, "m"))?.[1] ?? NaN);
  const floors = [...zoneinfo.matchAll(/^\s+min\s+(\d+)\s*$/gm)].map((m) => Number(m[1]));
  if (!floors.length || !pageKb) return null;
  const room = kb("MemFree") + kb("Active\\(file\\)") + kb("Inactive\\(file\\)") + kb("SReclaimable") - pageKb * floors.reduce((a, b) => a + b, 0);
  return Number.isFinite(room) ? room / 1048576 : null;
}

export function readHost({ proc = process.env.HOST_PROC_PATH || "/proc", sys = process.env.HOST_SYS_PATH || "/sys", pageKb = PAGE_KB } = {}) {
  const attempt = (read) => {
    try {
      return read();
    } catch {
      return null;
    }
  };
  const thermal = path.join(sys, "class/thermal");
  const zone = (name, file) => attempt(() => fs.readFileSync(path.join(thermal, name, file), "utf8").trim());
  const zones = (attempt(() => fs.readdirSync(thermal)) ?? [])
    .filter((name) => name.startsWith("thermal_zone") && zone(name, "mode") !== "disabled")
    .map((name) => Number(zone(name, "temp") || NaN) / 1000);
  const temps = zones.filter((c) => Number.isFinite(c) && c > 0);
  return {
    hottestC: temps.length ? Math.max(...temps) : null,
    roomGib: attempt(() => roomGib(fs.readFileSync(path.join(proc, "meminfo"), "utf8"), fs.readFileSync(path.join(proc, "zoneinfo"), "utf8"), pageKb)),
    unreadZones: zones.length - temps.length,
  };
}

export class GuardRunner {
  constructor({ read = readHost, now = () => performance.now() / 1000, winner = WINNER } = {}) {
    this._read = read;
    this._now = now;
    this._winner = winner;
    this._guards = GUARDS.map((plugin) => ({ plugin, guard: createGuard(plugin) }));
    this._last = null;
    this._timer = null;
  }

  tick() {
    const t = this._now();
    let sample;
    try {
      sample = this._read();
    } catch {
      sample = { hottestC: null, roomGib: null };
    }
    this._last = { t, sample, results: this._guards.map(({ plugin, guard }) => {
      const result = guard.update({ t, ...sample });
      return { id: plugin.id, ...result, verdict: result.verdict === "run" && sample.unreadZones > 0 ? "unknown" : result.verdict };
    }) };
  }

  start() {
    if (this._timer) return;
    this.tick();
    this._timer = setInterval(() => this.tick(), EVERY_MS);
    this._timer.unref();
  }

  stop() {
    clearInterval(this._timer);
    this._timer = null;
  }

  status() {
    const age = this._last ? this._now() - this._last.t : null;
    const fresh = age != null && age <= STALE_S;
    const chosen = fresh ? this._last.results.find((r) => r.id === this._winner) : null;
    return {
      verdict: chosen?.verdict ?? "unknown",
      reasons: chosen?.reasons ?? [],
      winner: this._winner,
      ageS: age == null ? null : Math.round(age * 10) / 10,
      sample: this._last?.sample ?? null,
      guards: fresh ? Object.fromEntries(this._last.results.map((r) => [r.id, r.verdict])) : {},
    };
  }
}

export function registerGuardRoutes(app, runner) {
  app.get("/api/guard", (_req, res) => {
    res.set("Cache-Control", "no-store");
    res.json(runner.status());
  });
}
