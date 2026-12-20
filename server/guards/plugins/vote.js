import ewma from "./ewma.js";
import hysteresis from "./hysteresis.js";
import slope from "./slope.js";
export default {
  id: "vote",
  name: "Two of three agree",
  why: "Pauses when two of the level, smoothed and trend rules agree, so no single rule's quirk decides.",
  create() {
    const members = [hysteresis, ewma, slope].map((plugin) => plugin.create());
    return { step: (u, dt, danger) => members.map((m) => m.step(u, dt, danger)).filter(Boolean).length >= 2 };
  },
};
