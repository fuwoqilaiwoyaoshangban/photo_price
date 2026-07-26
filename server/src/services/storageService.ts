import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { uploadsDir } from "../config/paths.js";

export const storageService = {
  async saveImage(file: Express.Multer.File, prefix = "rec") {
    await mkdir(uploadsDir, { recursive: true });

    const extension = extensionFromMime(file.mimetype);
    const id = `${prefix}_${nanoid(12)}`;
    const filename = `${id}${extension}`;
    const filePath = path.join(uploadsDir, filename);

    await writeFile(filePath, file.buffer);

    const publicBaseUrl = process.env.PUBLIC_BASE_URL || "http://localhost:3000";
    return {
      id,
      url: `${publicBaseUrl}/uploads/${filename}`
    };
  }
};

function extensionFromMime(mime: string) {
  if (mime === "image/png") {
    return ".png";
  }
  if (mime === "image/webp") {
    return ".webp";
  }
  return ".jpg";
}
