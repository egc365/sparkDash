export default {
  id: "quantile",
  name: "Most of the last 20 seconds",
  why: "Pauses when a fifth of the last 20 s was near the hold level, whatever the readings between did.",
  create() {
    let clock = 0;
    let points = [];
    let on = false;
    return {
      step(u, dt) {
        clock += dt;
        points.push([clock, u]);
        points = points.filter(([t]) => clock - t < 20);
        const sorted = points.map(([, x]) => x).sort((x, y) => x - y);
        const high = sorted[Math.floor(0.8 * (sorted.length - 1))];
        return (on = on ? high > 0.3 : sorted.length >= 3 && high >= 0.9);
      },
    };
  },
};
