import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource
} from "@zxing/library";
import sharp from "sharp";

const formats = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.ITF
];

export function normalizeBarcode(raw?: string | null): string {
  const code = (raw || "").trim();
  if (/^\d{12}$/.test(code)) {
    return `0${code}`;
  }
  return code;
}

export const barcodeService = {
  async detect(buffer: Buffer): Promise<string | null> {
    const { data, info } = await sharp(buffer)
      .rotate()
      .resize({ width: 1600, withoutEnlargement: true })
      .grayscale()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const reader = new MultiFormatReader();
    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, formats);
    hints.set(DecodeHintType.TRY_HARDER, true);
    reader.setHints(hints);

    try {
      const source = new RGBLuminanceSource(new Uint8ClampedArray(data), info.width, info.height);
      const result = reader.decode(new BinaryBitmap(new HybridBinarizer(source)));
      const value = result.getText().trim();
      return value || null;
    } catch (_error) {
      return null;
    } finally {
      reader.reset();
    }
  }
};
