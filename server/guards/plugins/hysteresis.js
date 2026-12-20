export default {
  id: "hysteresis",
  name: "Two-level thermostat",
  why: "Pauses at the hold level and waits for the lower resume level, so it cannot flap.",
  create() {
    let on = false;
    return { step: (u) => (on = on ? u > 0 : u >= 1) };
  },
};
