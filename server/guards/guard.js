/**
 * Guard plugins decide when queued model work should pause so a Spark does not
 * overheat or run out of unified memory.
 *
 * A plugin is { id, name, why, create() }. create() returns a detector whose
 * step(u, dt, danger) says whether to pause. `u` is 0 at the resume level, 1 at
 * the hold level and `danger` at the stop level, so one detector serves both
 * heat and memory. Detectors keep their own state and never read a clock.
 */
export const LIMITS = Object.freeze({
  heat: Object.freeze({ key: "hottestC", resume: 72, hold: 85, stop: 95 }),
  memory: Object.freeze({ key: "roomGib", resume: 16, hold: 12, stop: 8 }),
});
/** A longer silence than this makes earlier samples useless for a trend. */
export const MAX_GAP_S = 10;

export function createGuard(plugin, limits = LIMITS) {
  const legs = Object.entries(limits).map(([name, limit]) => ({ name, limit, detector: plugin.create(), t: null, paused: false }));
  return {
    id: plugin.id,
    /** @param {{ t: number, hottestC?: number|null, roomGib?: number|null }} sample t in seconds */
    update(sample) {
      const reasons = [];
      const unknown = [];
      for (const leg of legs) {
        const value = sample[leg.limit.key];
        if (typeof value !== "number" || !Number.isFinite(value)) {
          unknown.push(leg.name);
          continue;
        }
        const { resume, hold, stop } = leg.limit;
        const scale = (x) => (x - resume) / (hold - resume);
        let dt = leg.t == null ? 1 : sample.t - leg.t;
        if (dt <= 0) continue;
        if (dt > MAX_GAP_S) {
          leg.detector = plugin.create();
          dt = 1;
        }
        leg.t = sample.t;
        leg.paused = leg.detector.step(scale(value), dt, scale(stop));
        if (leg.paused) reasons.push(leg.name);
      }
      const verdict = reasons.length ? "pause" : unknown.length ? "unknown" : "run";
      return { verdict, reasons, unknown };
    },
  };
}
