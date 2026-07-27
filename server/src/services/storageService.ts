import COS from "cos-nodejs-sdk-v5";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { uploadsDir } from "../config/paths.js";

export const activeStorageProvider = process.env.STORAGE_PROVIDER ||
  (process.env.NODE_ENV === "production" ? "cos" : "local");

if (!["local", "cos"].includes(activeStorageProvider)) {
  throw new Error(`Unsupported STORAGE_PROVIDER: ${activeStorageProvider}`);
}

export const usesLocalStorage = activeStorageProvider === "local";

let cosClient: COS | null = null;

export const storageService = {
  async saveImage(file: Express.Multer.File, prefix = "rec") {
    return this.saveBuffer({
      buffer: file.buffer,
      mimetype: file.mimetype,
      prefix
    });
  },

  async saveBuffer(input: {
    buffer: Buffer;
    mimetype: string;
    prefix: string;
    id?: string;
  }) {
    const extension = extensionFromMime(input.mimetype);
    const id = input.id || `${input.prefix}_${nanoid(12)}`;
    const filename = `${id}${extension}`;

    if (usesLocalStorage) {
      await mkdir(uploadsDir, { recursive: true });
      await writeFile(path.join(uploadsDir, filename), input.buffer);
      return { id, url: `${publicBaseUrl()}/uploads/${filename}`, key: filename };
    }

    const key = objectKey(filename);
    await putCosObject(key, input.buffer, input.mimetype);
    return { id, url: `${publicBaseUrl()}/${key}`, key };
  }
};

function putCosObject(key: string, body: Buffer, contentType: string) {
  const bucket = requiredEnv("COS_BUCKET");
  const region = requiredEnv("COS_REGION");
  return new Promise<void>((resolve, reject) => {
    getCosClient().putObject(
      {
        Bucket: bucket,
        Region: region,
        Key: key,
        Body: body,
        ContentType: contentType
      },
      (error) => error ? reject(error) : resolve()
    );
  });
}

function getCosClient() {
  if (!cosClient) {
    cosClient = new COS({
      SecretId: requiredEnv("COS_SECRET_ID"),
      SecretKey: requiredEnv("COS_SECRET_KEY")
    });
  }
  return cosClient;
}

function publicBaseUrl() {
  const configured = process.env.PUBLIC_BASE_URL?.replace(/\/$/, "");
  if (configured) {
    return configured;
  }
  if (usesLocalStorage) {
    return "http://localhost:3000";
  }
  const bucket = requiredEnv("COS_BUCKET");
  const region = requiredEnv("COS_REGION");
  return `https://${bucket}.cos.${region}.myqcloud.com`;
}

function objectKey(filename: string) {
  const prefix = (process.env.COS_PREFIX || "photo-price").replace(/^\/+|\/+$/g, "");
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "/");
  return `${prefix}/${date}/${filename}`;
}

function requiredEnv(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required when STORAGE_PROVIDER=cos`);
  }
  return value;
}

function extensionFromMime(mime: string) {
  if (mime === "image/png") {
    return ".png";
  }
  if (mime === "image/webp") {
    return ".webp";
  }
  return ".jpg";
}
