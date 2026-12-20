const NOISE = 0.04;
const DRIFT = 1e-5;
export default {
  id: "kalman",
  name: "Noise-aware forecast",
  why: "Tracks level and speed with their uncertainty, and pauses when a cautious 30 s forecast crosses the stop level.",
  create() {
    let x = null;
    let v = 0;
    let [a, b, c] = [NOISE, 0, 1e-4];
    let on = false;
    return {
      step(u, dt, danger) {
        if (x == null) x = u;
        else {
          x += v * dt;
          a += 2 * dt * b + dt * dt * c + (DRIFT * dt ** 3) / 3;
          b += dt * c + (DRIFT * dt * dt) / 2;
          c += DRIFT * dt;
          const [kx, kv] = [a / (a + NOISE), b / (a + NOISE)];
          const miss = u - x;
          x += kx * miss;
          v += kv * miss;
          [a, b, c] = [(1 - kx) * a, (1 - kx) * b, c - kv * b];
        }
        const spread = Math.sqrt(Math.max(0, a + 60 * b + 900 * c));
        return (on = on ? x > 0.3 : x >= 1 || (x >= 0.3 && x + 30 * v + spread >= danger));
      },
    };
  },
};
