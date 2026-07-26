import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";

const uploadDir = path.resolve(process.cwd(), "uploads");

export const storageService = {
  async saveImage(file: Express.Multer.File) {
    await mkdir(uploadDir, { recursive: true });

    const extension = extensionFromMime(file.mimetype);
    const id = `rec_${nanoid(12)}`;
    const filename = `${id}${extension}`;
    const filePath = path.join(uploadDir, filename);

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
