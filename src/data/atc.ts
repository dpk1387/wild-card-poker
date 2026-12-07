// Equity of each of the 169 starting hands against a random hand (any two
// cards), heads-up, preflop. Monte Carlo: every one of the 1,326 combos runs
// against random opponents and each class is the mean of its combos. Values are
// percents, not shares; the margin is about +-1 point per class at 3,000
// trials, so read whole percents. The tables themselves ride inside each
// solved preset (public/presets/<key>.json) so the Equity grid can follow
// every house-rule switch.

export const ATC_COMBOS = 1326;
export const ATC_TRIALS = 3000;

export type AtcTable = Record<string, number>;
