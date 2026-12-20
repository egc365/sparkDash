export default {
  id: "crossover",
  name: "Fast average over slow",
  why: "Pauses when the 3 s average pulls clear of the 60 s average, the shape of a load spike starting.",
  create() {
    let fast = null;
    let slow = null;
    let on = false;
    return {
      step(u, dt) {
        fast = fast == null ? u : fast + (1 - Math.exp(-dt / 3)) * (u - fast);
        slow = slow == null ? u : slow + (1 - Math.exp(-dt / 60)) * (u - slow);
        return (on = on ? fast > slow || fast > 0.7 : fast >= 1 || (fast >= 0.6 && fast - slow >= 0.4));
      },
    };
  },
};
