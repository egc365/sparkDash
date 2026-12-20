const median = (xs) => {
  const s = [...xs].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
};
export default {
  id: "outlier",
  name: "Unusual for this minute",
  why: "Compares each reading with the last minute's own median and spread, so it adapts to a warm room.",
  create() {
    let clock = 0;
    let points = [];
    let on = false;
    return {
      step(u, dt) {
        clock += dt;
        points.push([clock, u]);
        points = points.filter(([t]) => clock - t <= 60);
        const values = points.map(([, x]) => x);
        const mid = median(values);
        const spread = median(values.map((x) => Math.abs(x - mid)));
        return (on = on ? u > 0.3 : u >= 1.2 || (u >= 0.7 && u > mid + 1.5 * spread));
      },
    };
  },
};
