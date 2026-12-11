/*
 * Fair randomness for Spin Matrix.
 *
 * Every pick is decided here with crypto.getRandomValues (not Math.random),
 * using rejection sampling so each item is exactly equally likely.
 * Picker styles never choose the result: they only animate to it.
 */

/** Returns a whole number from 0 to n - 1, each equally likely. */
export function randomInt(n) {
  if (!Number.isInteger(n) || n <= 0) throw new RangeError('randomInt needs n >= 1');
  if (n === 1) return 0;
  const RANGE = 0x100000000;              // 2^32 possible values
  const limit = RANGE - (RANGE % n);      // largest multiple of n below 2^32
  const buf = new Uint32Array(1);
  let x;
  do {
    crypto.getRandomValues(buf);
    x = buf[0];
  } while (x >= limit);                   // reject the uneven tail to avoid bias
  return x % n;
}

/** Returns a number in [0, 1). Used for landing offsets and random durations. */
export function randomFloat() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 0x100000000;
}
