import sharp from "sharp";
import type { ImageFingerprint } from "../types/catalog.js";

const GLOBAL_HASH_WIDTH = 9;
const GLOBAL_HASH_HEIGHT = 8;
const GLOBAL_COLOR_SIZE = 4;
const CENTER_HASH_WIDTH = 17;
const CENTER_HASH_HEIGHT = 16;
const CENTER_COLOR_SIZE = 8;

export const imageFingerprintService = {
  async create(buffer: Buffer): Promise<ImageFingerprint> {
    const centerBuffer = await sharp(buffer)
      .rotate()
      .resize(512, 512, { fit: "cover", position: "centre" })
      .extract({ left: 96, top: 64, width: 320, height: 384 })
      .toBuffer();
    const [global, center] = await Promise.all([
      createFingerprintView(
        sharp(buffer).rotate(),
        GLOBAL_HASH_WIDTH,
        GLOBAL_HASH_HEIGHT,
        GLOBAL_COLOR_SIZE
      ),
      createFingerprintView(
        sharp(centerBuffer),
        CENTER_HASH_WIDTH,
        CENTER_HASH_HEIGHT,
        CENTER_COLOR_SIZE
      )
    ]);

    return {
      differenceHash: global.differenceHash,
      colorVector: global.colorVector,
      centerDifferenceHash: center.differenceHash,
      centerColorVector: center.colorVector
    };
  },

  similarity(left: ImageFingerprint, right: ImageFingerprint): number {
    const global = viewSimilarity(
      left.differenceHash,
      left.colorVector,
      right.differenceHash,
      right.colorVector
    );
    const hasCenterFeatures = Boolean(
      left.centerDifferenceHash &&
      left.centerColorVector &&
      right.centerDifferenceHash &&
      right.centerColorVector
    );
    const center = hasCenterFeatures
      ? viewSimilarity(
          left.centerDifferenceHash,
          left.centerColorVector,
          right.centerDifferenceHash,
          right.centerColorVector
        )
      : global;
    const backgroundTolerantScore = 0.15 * global.score + 0.85 * center.score;
    const alignmentTolerantScore = hasCenterFeatures
      ? 0.25 * global.hashScore +
        0.20 * global.colorScore +
        0.25 * center.hashScore +
        0.30 * center.colorScore
      : global.score;

    return round(Math.max(backgroundTolerantScore, alignmentTolerantScore), 4);
  },

  productSimilarity(query: ImageFingerprint, samples: ImageFingerprint[]) {
    const ranked = samples
      .map((sample, index) => ({
        index,
        score: this.similarity(query, sample)
      }))
      .sort((left, right) => right.score - left.score);
    const best = ranked[0];
    if (!best) {
      return { confidence: 0, bestIndex: -1, bestScore: 0 };
    }

    const second = ranked[1];
    const confidence = second
      ? 0.85 * best.score + 0.15 * second.score
      : best.score;

    return {
      confidence: round(confidence, 4),
      bestIndex: best.index,
      bestScore: best.score
    };
  }
};

async function createFingerprintView(
  image: sharp.Sharp,
  hashWidth: number,
  hashHeight: number,
  colorSize: number
) {
  const [grayPixels, colorPixels] = await Promise.all([
    image.clone().resize(hashWidth, hashHeight, { fit: "fill" }).grayscale().raw().toBuffer(),
    image.clone().resize(colorSize, colorSize, { fit: "fill" }).removeAlpha().raw().toBuffer()
  ]);

  return {
    differenceHash: createDifferenceHash(grayPixels, hashWidth, hashHeight),
    colorVector: createColorVector(colorPixels)
  };
}

function viewSimilarity(
  leftHash: string,
  leftColor: number[],
  rightHash: string,
  rightColor: number[]
) {
  const hashScore = hashSimilarity(leftHash, rightHash);
  const colorScore = vectorSimilarity(leftColor, rightColor);
  return {
    hashScore,
    colorScore,
    score: 0.65 * hashScore + 0.35 * colorScore
  };
}

function createDifferenceHash(pixels: Buffer, width: number, height: number): string {
  let hash = 0n;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width - 1; x += 1) {
      const offset = y * width + x;
      hash = (hash << 1n) | (pixels[offset] > pixels[offset + 1] ? 1n : 0n);
    }
  }

  return hash.toString(16).padStart(((width - 1) * height) / 4, "0");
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

  return 1 - distance / (Math.max(left.length, right.length) * 4);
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
