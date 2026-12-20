export default {
  id: "ewma",
  name: "Smoothed level",
  why: "Follows a ten-second weighted average, so sustained heat counts and flicker does not.",
  create() {
    let level = null;
    let on = false;
    return {
      step(u, dt) {
        level = level == null ? u : level + (1 - Math.exp(-dt / 10)) * (u - level);
        return (on = on ? level > 0.3 : level >= 0.9);
      },
    };
  },
};
