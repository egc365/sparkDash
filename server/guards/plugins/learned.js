/** Trained with PyTorch on one reading a second; the project is spark-guard-forks. */
const WEIGHTS = [1.39051, 1.17214, 1.30413, -0.135394];
const BIAS = -2.70927;
const THRESHOLD = 0.2;
const WINDOW = 60;
const BACKSTOP = 1.2;

const median = (xs) => [...xs].sort((x, y) => x - y)[(xs.length - 1) >> 1];
export default {
  id: "learned",
  name: "Learned weights",
  why: "Weighs the level, how unusual it is for the last minute, and the last ten seconds' change, with weights fitted to simulated dangers.",
  create() {
    let past = null;
    return {
      step(u) {
        past = past ? [...past.slice(1), u] : Array(WINDOW).fill(u);
        const mid = median(past);
        const spread = median(past.map((x) => Math.abs(x - mid)));
        const z = [u, u - mid, spread, u - past[WINDOW - 11]].reduce((sum, x, i) => sum + WEIGHTS[i] * x, BIAS);
        return u >= BACKSTOP || 1 / (1 + Math.exp(-z)) >= THRESHOLD;
      },
    };
  },
};
