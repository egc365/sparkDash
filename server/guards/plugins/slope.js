export default {
  id: "slope",
  name: "Time to limit",
  why: "Fits a line through 30 s of readings and pauses when it reaches the stop level within a minute.",
  create() {
    let clock = 0;
    let points = [];
    let on = false;
    return {
      step(u, dt, danger) {
        clock += dt;
        points.push([clock, u]);
        points = points.filter(([t]) => clock - t <= 30);
        const n = points.length;
        const mt = points.reduce((s, [t]) => s + t, 0) / n;
        const mu = points.reduce((s, [, x]) => s + x, 0) / n;
        const tt = points.reduce((s, [t]) => s + (t - mt) ** 2, 0);
        const rate = n >= 8 && tt > 0 ? points.reduce((s, [t, x]) => s + (t - mt) * (x - mu), 0) / tt : 0;
        const fit = mu + rate * (clock - mt);
        const soon = fit >= 0.3 && rate > 0 && (danger - fit) / rate <= 60;
        return (on = on ? fit > 0.3 : soon || fit >= 1);
      },
    };
  },
};
