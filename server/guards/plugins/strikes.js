export default {
  id: "strikes",
  name: "Three strikes",
  why: "Ignores a one-second spike; acts after three readings in a row at the hold level.",
  create() {
    let strikes = 0;
    return { step: (u) => (strikes = u >= 1 ? strikes + 1 : 0) >= 3 };
  },
};
