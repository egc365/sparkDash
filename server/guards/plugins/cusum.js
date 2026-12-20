export default {
  id: "cusum",
  name: "Running total",
  why: "Adds up time spent above a mild level, so a long warm spell trips it as surely as a short hot one.",
  create() {
    let sum = 0;
    let on = false;
    return {
      step(u, dt) {
        sum = Math.min(6, Math.max(0, sum + (u - 0.7) * dt));
        return (on = on ? sum > 0 : sum >= 3);
      },
    };
  },
};
