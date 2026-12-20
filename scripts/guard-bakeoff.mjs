#!/usr/bin/env node
/**
 * Compares the guard plugins. Usage: guard-bakeoff.mjs MEASUREMENTS_DIR OUT_DIR
 *
 * No recording contains a real 95 C or under-8-GiB moment, so dangers are
 * simulated climbs laid over real sensor noise. Rule, fixed before scoring:
 *   1. choose on recordings before SPLIT, report on the later ones;
 *   2. a danger is caught when the guard is paused for the whole LEAD before it;
 *   3. among plugins within 1 point of the most caught, the least needless pausing wins.
 * `learned` was trained on the `choose` cases, so it takes no part in step 1.
 * `unseen` repeats the report with climbs that speed up or move in steps, shapes no plugin was trained on.
 * `learned` was then picked after its `report` and `unseen` scores were known, so those are selection evidence.
 * `final` was added after the plugins were frozen: new draws, and climbs that ease in, slip back halfway and go on.
 *   Rule, fixed before its first run: `learned` stays only if its 95% interval lies wholly above the step 1 winner's.
 */
import fs from "node:fs";
import path from "node:path";
import { createGuard, LIMITS } from "../server/guards/guard.js";
import { GUARDS } from "../server/guards/index.js";

const [dir, out] = process.argv.slice(2);
const SPLIT = Date.parse("2026-12-18T00:00:00-05:00") / 1000;
const CASES = 400;
const START = 120;
const STEP_S = 15;
const skipped = {};

function rows(file) {
  const [head, ...lines] = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
  const names = head.split("\t");
  return lines.flatMap((line) => {
    const cells = line.split("\t");
    if (line.includes("\0") || cells.length !== names.length) {
      skipped[path.basename(file)] = (skipped[path.basename(file)] ?? 0) + 1;
      return [];
    }
    return [Object.fromEntries(names.map((n, i) => [n, cells[i]]))];
  });
}
function runs(samples) {
  const result = [];
  for (const s of samples) {
    const run = result.at(-1);
    if (run && s.t - run.at(-1).t <= 10 && s.t > run.at(-1).t) run.push(s);
    else result.push([s]);
  }
  return result.filter((r) => r.length >= 60);
}
const heat = rows(path.join(dir, "mem-guard.tsv"))
  .map((r) => ({ t: +r.epoch_ms / 1000, v: +r.hottest_c })).filter((s) => s.t > 0 && s.v > 0).sort((a, b) => a.t - b.t);
const flight = fs.readdirSync(path.join(dir, "flight")).filter((f) => f.endsWith(".tsv")).sort()
  .flatMap((f) => rows(path.join(dir, "flight", f)))
  .map((r) => ({ t: Date.parse(`${r.time}-05:00`) / 1000, heat: +r.hottest_c, v: +r.free_gib + +r.cached_gib - 8 }))
  .filter((s) => s.t > 0 && s.heat > 0 && Number.isFinite(s.v));
const half = flight[Math.floor(flight.length / 2)].t;
const calls = rows(path.join(dir, "clef-queue.tsv")).filter((r) => +r.epoch_ms / 1000 < SPLIT && r.http === "200").map((r) => +r.clef_ms / 1000).sort((a, b) => a - b);
const LEAD = Math.max(5, Math.ceil(calls[Math.floor(0.95 * calls.length)]));

const splits = {
  choose: { heat: runs(heat.filter((s) => s.t < SPLIT)), memory: runs(flight.filter((s) => s.t < half)) },
  report: { heat: runs([...heat.filter((s) => s.t >= SPLIT)]).concat(runs(flight.map((s) => ({ t: s.t, v: s.heat })))), memory: runs(flight.filter((s) => s.t >= half)) },
};

function random(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

function noise(pool, rnd, length) {
  const run = pool[Math.floor(rnd() * pool.length)];
  const span = Math.min(240, run.length);
  const at = Math.floor(rnd() * (run.length - span + 1));
  const values = run.slice(at, at + span).map((s) => s.v);
  const mid = median(values);
  const period = 2 * span - 2;
  return Array.from({ length }, (_, i) => {
    const k = i % period;
    return values[k < span ? k : period - k] - mid;
  });
}
/** Danger climbs to the stop level; its safe twin levels off short of the hold level; a spike lasts 1 to 3 s. */
function makeCase(leg, kind, pool, rnd, shape) {
  const unseen = shape === "unseen";
  const between = (a, b) => a + (b - a) * rnd();
  const isHeat = leg === "heat";
  const sign = isHeat ? 1 : -1;
  const base = isHeat ? between(55, 78) : between(19, 40);
  const rate = Math.exp(isHeat ? between(Math.log(0.1), Math.log(3)) : between(Math.log(0.05), Math.log(2)));
  const top = kind === "danger" ? (isHeat ? 99 : 5) : kind === "plateau" ? (isHeat ? between(base, 81) : between(14, base)) : base;
  const climb = Math.ceil(Math.abs(top - base) / rate);
  const length = START + climb + (kind === "danger" ? 5 : 180) + (unseen ? STEP_S : 0);
  const speedsUp = unseen && rnd() < 0.5;
  const slipsBack = (p) => p * p * (3 - 2 * p) - 0.1 * Math.exp(-(((p - 0.5) / 0.05) ** 2));
  const moved = (k) => shape === "final" ? Math.abs(top - base) * slipsBack(Math.min(1, k / Math.max(1, climb))) : !unseen ? rate * k : speedsUp ? Math.abs(top - base) * (k / Math.max(1, climb)) ** 2.5 : rate * STEP_S * Math.floor(k / STEP_S);
  const spikes = new Set();
  if (kind === "spike") for (let n = 0; n < 4; n++) {
    const s = Math.floor(between(20, length - 5));
    for (let k = 0; k < 1 + Math.floor(rnd() * 3); k++) spikes.add(s + k);
  }
  const peak = isHeat ? between(86, 93) : between(9, 11.5);
  const values = noise(pool, rnd, length).map((e, i) => spikes.has(i) ? peak : base + sign * Math.min(Math.abs(top - base), moved(Math.max(0, i - START))) + e);
  if (!values.every(Number.isFinite)) throw new Error(`${leg} ${kind} case has a value that is not a number`);
  const stop = LIMITS[leg].stop;
  const event = kind === "danger" ? values.findIndex((v, i) => i >= START && (isHeat ? v >= stop : v < stop)) : -1;
  return { leg, kind, rate, values, event };
}
function verdicts(plugin, leg, values, times) {
  const guard = createGuard(plugin, { [leg]: LIMITS[leg] });
  return values.map((v, i) => guard.update({ t: times ? times[i] : i, [LIMITS[leg].key]: v }).verdict === "pause");
}
function wilson(k, n) {
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d, w = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [mid - w, mid + w].map((x) => +(100 * x).toFixed(1));
}
function score(cases, pool) {
  return GUARDS.map((plugin) => {
    const tally = { heat: [0, 0], memory: [0, 0] };
    let wasted = 0, safe = 0;
    for (const c of cases) {
      const paused = verdicts(plugin, c.leg, c.values);
      if (c.kind === "danger") {
        if (c.event < 0) continue;
        tally[c.leg][1]++;
        if (paused.slice(c.event - LEAD, c.event + 1).every(Boolean)) tally[c.leg][0]++;
      } else {
        safe += paused.length;
        wasted += paused.filter(Boolean).length;
      }
    }
    let realPaused = 0, real = 0;
    for (const run of pool.heat) {
      const paused = verdicts(plugin, "heat", run.map((s) => s.v), run.map((s) => s.t));
      real += paused.length;
      realPaused += paused.filter(Boolean).length;
    }
    const caught = tally.heat[0] + tally.memory[0], n = tally.heat[1] + tally.memory[1];
    const pct = (a, b) => +((100 * a) / b).toFixed(1);
    return { id: plugin.id, caught: pct(caught, n), ci95: wilson(caught, n), heat: pct(...tally.heat), memory: pct(...tally.memory), needless: pct(wasted, safe), realPaused: pct(realPaused, real) };
  });
}
const results = {}, data = {};
for (const [i, [name, pool]] of Object.entries({ ...splits, unseen: splits.report, final: splits.report }).entries()) {
  const rnd = random(20261220 + i);
  const cases = ["heat", "memory"].flatMap((leg) => ["danger", "plateau", "spike"].flatMap((kind) => Array.from({ length: CASES }, () => makeCase(leg, kind, pool[leg], rnd, name))));
  data[name] = cases;
  results[name] = score(cases, pool);
}
const chosenFrom = results.choose.filter((r) => r.id !== "learned");
const best = Math.max(...chosenFrom.map((r) => r.caught));
const winner = chosenFrom.filter((r) => r.caught >= best - 1).sort((a, b) => a.needless - b.needless)[0].id;
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, "cases.json"), JSON.stringify({ lead: LEAD, limits: LIMITS, ...data }));
fs.writeFileSync(path.join(out, "results.json"), JSON.stringify({ lead: LEAD, cases: CASES, skipped, winner, results }, null, 1));
console.log(`lead ${LEAD}s | recordings: choose ${splits.choose.heat.flat().length} heat rows, report ${splits.report.heat.flat().length} | unreadable rows skipped ${JSON.stringify(skipped)}`);
for (const [name, table] of Object.entries(results)) {
  console.log(`\n${name}`);
  console.table(Object.fromEntries(table.sort((a, b) => b.caught - a.caught || a.needless - b.needless).map(({ id, ci95, ...r }) => [id, { ...r, ci95: ci95.join("-") }])));
}
for (const [name, cases] of Object.entries(data)) console.log(`${name}: ${cases.filter((c) => c.kind === "danger" && c.event < 0).length} dangers never reached the stop level and are not scored`);
const row = (id) => results.final.find((r) => r.id === id);
console.log(`winner chosen on older recordings: ${winner}; learned stays: ${row("learned").ci95[0] > row(winner).ci95[1]}`);
