import sharp from "sharp";
import type { ImageFingerprint } from "../types/catalog.js";

const HASH_WIDTH = 9;
const HASH_HEIGHT = 8;
const COLOR_SIZE = 4;

export const imageFingerprintService = {
  async create(buffer: Buffer): Promise<ImageFingerprint> {
    const [grayPixels, colorPixels] = await Promise.all([
      sharp(buffer)
        .rotate()
        .resize(HASH_WIDTH, HASH_HEIGHT, { fit: "fill" })
        .grayscale()
        .raw()
        .toBuffer(),
      sharp(buffer)
        .rotate()
        .resize(COLOR_SIZE, COLOR_SIZE, { fit: "fill" })
        .removeAlpha()
        .raw()
        .toBuffer()
    ]);

    return {
      differenceHash: createDifferenceHash(grayPixels),
      colorVector: createColorVector(colorPixels)
    };
  },

  similarity(left: ImageFingerprint, right: ImageFingerprint): number {
    const hashScore = hashSimilarity(left.differenceHash, right.differenceHash);
    const colorScore = vectorSimilarity(left.colorVector, right.colorVector);
    return round(0.65 * hashScore + 0.35 * colorScore, 4);
  }
};

function createDifferenceHash(pixels: Buffer): string {
  let hash = 0n;

  for (let y = 0; y < HASH_HEIGHT; y += 1) {
    for (let x = 0; x < HASH_WIDTH - 1; x += 1) {
      const offset = y * HASH_WIDTH + x;
      hash = (hash << 1n) | (pixels[offset] > pixels[offset + 1] ? 1n : 0n);
    }
  }

  return hash.toString(16).padStart(16, "0");
}

function createColorVector(pixels: Buffer): number[] {
  const vector: number[] = [];

  for (let offset = 0; offset < pixels.length; offset += 3) {
    const red = pixels[offset];
    const green = pixels[offset + 1];
    const blue = pixels[offset + 2];
    const total = Math.max(red + green + blue, 1);

    vector.push(round(red / total, 4), round(green / total, 4), round(blue / total, 4));
  }

  return vector;
}

function hashSimilarity(left: string, right: string): number {
  let difference = BigInt(`0x${left}`) ^ BigInt(`0x${right}`);
  let distance = 0;

  while (difference > 0n) {
    distance += Number(difference & 1n);
    difference >>= 1n;
  }

  return 1 - distance / 64;
}

function vectorSimilarity(left: number[], right: number[]): number {
  if (left.length !== right.length || left.length === 0) {
    return 0;
  }

  const averageDifference = left.reduce(
    (total, value, index) => total + Math.abs(value - right[index]),
    0
  ) / left.length;

  return Math.max(0, 1 - averageDifference * 2);
}

function round(value: number, digits: number) {
  const multiplier = 10 ** digits;
  return Math.round(value * multiplier) / multiplier;
}
