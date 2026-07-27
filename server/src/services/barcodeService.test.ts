import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { barcodeService } from "./barcodeService.js";

const leftOdd = [
  "0001101", "0011001", "0010011", "0111101", "0100011",
  "0110001", "0101111", "0111011", "0110111", "0001011"
];
const leftEven = [
  "0100111", "0110011", "0011011", "0100001", "0011101",
  "0111001", "0000101", "0010001", "0001001", "0010111"
];
const right = [
  "1110010", "1100110", "1101100", "1000010", "1011100",
  "1001110", "1010000", "1000100", "1001000", "1110100"
];
const parity = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG",
  "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

test("decodes an EAN-13 barcode from a product photo", async () => {
  const value = "5901234123457";
  const image = await renderBarcode(value);

  assert.equal(await barcodeService.detect(image), value);
});

async function renderBarcode(value: string) {
  const digits = value.split("").map(Number);
  const leftDigits = digits.slice(1, 7);
  const rightDigits = digits.slice(7);
  const leftBits = leftDigits
    .map((digit, index) => parity[digits[0]][index] === "L" ? leftOdd[digit] : leftEven[digit])
    .join("");
  const rightBits = rightDigits.map((digit) => right[digit]).join("");
  const bits = `101${leftBits}01010${rightBits}101`;
  const moduleWidth = 5;
  const quietModules = 12;
  const width = (bits.length + quietModules * 2) * moduleWidth;
  const bars = bits
    .split("")
    .map((bit, index) => bit === "1"
      ? `<rect x="${(index + quietModules) * moduleWidth}" y="20" width="${moduleWidth}" height="220"/>`
      : "")
    .join("");
  const svg = `<svg width="${width}" height="260" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="#ffffff"/>
    <g fill="#000000">${bars}</g>
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}
