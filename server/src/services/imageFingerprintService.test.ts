import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import type { ImageFingerprint } from "../types/catalog.js";
import { imageFingerprintService } from "./imageFingerprintService.js";

test("keeps a centered product match when the photo background changes", async () => {
  const [lightBackground, darkBackground, otherProduct, blankPhoto] = await Promise.all([
    createProductPhoto("#f1f5f9", "bottle"),
    createProductPhoto("#315c48", "bottle"),
    createProductPhoto("#f1f5f9", "box"),
    sharp({
      create: { width: 600, height: 800, channels: 3, background: "#ffffff" }
    }).jpeg().toBuffer()
  ]);
  const [rotatedProduct, zoomedProduct] = await Promise.all([
    sharp(lightBackground)
      .rotate(10, { background: "#f1f5f9" })
      .jpeg()
      .toBuffer(),
    sharp(lightBackground)
      .resize(720, 960)
      .extract({ left: 60, top: 80, width: 600, height: 800 })
      .jpeg()
      .toBuffer()
  ]);

  const [
    lightFingerprint,
    darkFingerprint,
    otherFingerprint,
    blankFingerprint,
    rotatedFingerprint,
    zoomedFingerprint
  ] = await Promise.all([
    imageFingerprintService.create(lightBackground),
    imageFingerprintService.create(darkBackground),
    imageFingerprintService.create(otherProduct),
    imageFingerprintService.create(blankPhoto),
    imageFingerprintService.create(rotatedProduct),
    imageFingerprintService.create(zoomedProduct)
  ]);

  const backgroundVariantScore = imageFingerprintService.similarity(
    lightFingerprint,
    darkFingerprint
  );
  const otherProductScore = imageFingerprintService.similarity(
    lightFingerprint,
    otherFingerprint
  );
  const blankScore = imageFingerprintService.similarity(lightFingerprint, blankFingerprint);
  const rotatedScore = imageFingerprintService.similarity(lightFingerprint, rotatedFingerprint);
  const zoomedScore = imageFingerprintService.similarity(lightFingerprint, zoomedFingerprint);
  const multiSampleScore = imageFingerprintService.productSimilarity(rotatedFingerprint, [
    otherFingerprint,
    lightFingerprint,
    darkFingerprint
  ]);
  const unrelatedMultiSampleScore = imageFingerprintService.productSimilarity(otherFingerprint, [
    lightFingerprint,
    darkFingerprint
  ]);
  const blankMultiSampleScore = imageFingerprintService.productSimilarity(blankFingerprint, [
    lightFingerprint,
    darkFingerprint
  ]);

  assert.ok(backgroundVariantScore >= 0.6, `background score was ${backgroundVariantScore}`);
  assert.ok(
    backgroundVariantScore > otherProductScore,
    `background score ${backgroundVariantScore} should exceed other product ${otherProductScore}`
  );
  assert.ok(otherProductScore < 0.76, `unrelated product score was ${otherProductScore}`);
  assert.ok(blankScore < 0.76, `blank photo score was ${blankScore}`);
  assert.ok(rotatedScore >= 0.76, `rotated product score was ${rotatedScore}`);
  assert.ok(zoomedScore >= 0.76, `zoomed product score was ${zoomedScore}`);
  assert.equal(multiSampleScore.bestIndex, 1);
  assert.ok(multiSampleScore.confidence >= 0.76, `multi-sample score was ${multiSampleScore.confidence}`);
  assert.ok(multiSampleScore.bestScore >= multiSampleScore.confidence);
  assert.ok(
    unrelatedMultiSampleScore.confidence < 0.76,
    `unrelated multi-sample score was ${unrelatedMultiSampleScore.confidence}`
  );
  assert.ok(
    blankMultiSampleScore.confidence < 0.76,
    `blank multi-sample score was ${blankMultiSampleScore.confidence}`
  );
});

test("supports fingerprints saved before center features were introduced", async () => {
  const image = await createProductPhoto("#f1f5f9", "bottle");
  const fingerprint = await imageFingerprintService.create(image);
  const legacy = {
    differenceHash: fingerprint.differenceHash,
    colorVector: fingerprint.colorVector
  } as ImageFingerprint;

  assert.equal(imageFingerprintService.similarity(fingerprint, legacy), 1);
});

async function createProductPhoto(background: string, product: "bottle" | "box") {
  const subject = product === "bottle"
    ? `<svg width="600" height="800" xmlns="http://www.w3.org/2000/svg">
        <rect x="215" y="85" width="170" height="90" rx="20" fill="#1967b3"/>
        <rect x="150" y="150" width="300" height="570" rx="70" fill="#f8fafc" stroke="#17202a" stroke-width="14"/>
        <rect x="165" y="340" width="270" height="190" fill="#e83535"/>
        <circle cx="300" cy="435" r="58" fill="#ffffff"/>
      </svg>`
    : `<svg width="600" height="800" xmlns="http://www.w3.org/2000/svg">
        <rect x="115" y="155" width="370" height="500" fill="#f9d648" stroke="#17202a" stroke-width="14"/>
        <path d="M145 215 L455 595 M455 215 L145 595" stroke="#24724a" stroke-width="42"/>
      </svg>`;

  return sharp({
    create: {
      width: 600,
      height: 800,
      channels: 3,
      background
    }
  })
    .composite([{ input: Buffer.from(subject), top: 0, left: 0 }])
    .jpeg()
    .toBuffer();
}
