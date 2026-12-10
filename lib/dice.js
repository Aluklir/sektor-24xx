import { randomInt } from 'node:crypto';

export const dieSizes = Object.freeze([4, 6, 8, 10, 12]);

// randomInt samples an unbiased integer using the system CSPRNG.
export function rollDie(sides) {
  if (!dieSizes.includes(sides)) throw new RangeError('Неизвестная кость.');
  return randomInt(1, sides + 1);
}
