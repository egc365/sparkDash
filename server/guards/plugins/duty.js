const CYCLE_S = 20;
export default {
  id: "duty",
  name: "Back off, then ease in",
  why: "Halves the share of time work may run when hot and earns it back slowly, like network congestion control.",
  create() {
    let clock = 0;
    let share = 1;
    let cut = false;
    return {
      step(u, dt) {
        clock += dt;
        if (clock >= CYCLE_S) {
          if (!cut && u < 0.7) share = Math.min(1, share + 0.05);
          clock %= CYCLE_S;
          cut = false;
        }
        if (u >= 1 && !cut) {
          share = Math.max(0.1, share / 2);
          cut = true;
        }
        return u >= 1 || clock >= share * CYCLE_S;
      },
    };
  },
};
