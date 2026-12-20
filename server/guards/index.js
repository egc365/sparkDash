import strikes from "./plugins/strikes.js";
import hysteresis from "./plugins/hysteresis.js";
import ewma from "./plugins/ewma.js";
import cusum from "./plugins/cusum.js";
import slope from "./plugins/slope.js";
import holt from "./plugins/holt.js";
import kalman from "./plugins/kalman.js";
import quantile from "./plugins/quantile.js";
import outlier from "./plugins/outlier.js";
import crossover from "./plugins/crossover.js";
import duty from "./plugins/duty.js";
import vote from "./plugins/vote.js";
import learned from "./plugins/learned.js";

export const GUARDS = Object.freeze([strikes, hysteresis, ewma, cusum, slope, holt, kalman, quantile, outlier, crossover, duty, vote, learned]);
