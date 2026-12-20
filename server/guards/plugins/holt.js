export default {
  id: "holt",
  name: "Level and trend forecast",
  why: "Smooths level and trend separately and pauses when the 30 s forecast crosses the stop level.",
  create() {
    let level = null;
    let trend = 0;
    let on = false;
    return {
      step(u, dt, danger) {
        if (level == null) level = u;
        else {
          const before = level;
          const guess = level + trend * dt;
          level = guess + (1 - Math.exp(-dt / 4)) * (u - guess);
          trend += (1 - Math.exp(-dt / 12)) * ((level - before) / dt - trend);
        }
        return (on = on ? level > 0.3 : level >= 1 || (level >= 0.3 && level + 30 * trend >= danger));
      },
    };
  },
};
