import { readFile } from "node:fs/promises";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { catalogDataFile, uploadsDir } from "../config/paths.js";
import { prisma } from "../services/prismaClient.js";
import { storageService } from "../services/storageService.js";
import type { CatalogImage, CatalogState } from "../types/catalog.js";
import type { RecognitionResult } from "../types/recognition.js";

const legacyCatalogFile = process.env.LEGACY_CATALOG_FILE
  ? path.resolve(process.env.LEGACY_CATALOG_FILE)
  : catalogDataFile;
const legacyUploadsDir = process.env.LEGACY_UPLOADS_DIR
  ? path.resolve(process.env.LEGACY_UPLOADS_DIR)
  : uploadsDir;

async function main() {
  const state = await readCatalog();
  const imageUrlMap = new Map<string, string>();
  let productCount = 0;
  let imageCount = 0;
  let priceCount = 0;
  let recognitionCount = 0;
  const productIds = new Set(state.products.map((product) => product.productId));
  const recognitionIds = new Set<string>();

  for (const product of state.products) {
    await prisma.product.upsert({
      where: { id: product.productId },
      create: {
        id: product.productId,
        storeId: product.storeId,
        createdByUserId: product.createdByUserId,
        name: product.name,
        barcode: product.barcode,
        createdAt: new Date(product.createdAt),
        updatedAt: new Date(product.updatedAt)
      },
      update: {
        storeId: product.storeId,
        createdByUserId: product.createdByUserId,
        name: product.name,
        barcode: product.barcode,
        updatedAt: new Date(product.updatedAt)
      }
    });
    productCount += 1;

    for (const image of product.images) {
      const existing = await prisma.productImage.findUnique({
        where: { id: image.imageId },
        select: { imageUrl: true }
      });
      const imageUrl = existing?.imageUrl || await copyLegacyImage(image, "product");
      imageUrlMap.set(image.imageUrl, imageUrl);

      if (!existing) {
        await prisma.productImage.create({
          data: {
            id: image.imageId,
            productId: product.productId,
            source: image.source,
            imageUrl,
            differenceHash: image.fingerprint.differenceHash,
            colorVector: asJson(image.fingerprint.colorVector),
            centerDifferenceHash: image.fingerprint.centerDifferenceHash,
            centerColorVector: asJson(image.fingerprint.centerColorVector),
            createdAt: new Date(image.createdAt)
          }
        });
        imageCount += 1;
      }
    }

    for (const price of product.prices) {
      const existing = await prisma.productPrice.findUnique({
        where: { id: price.priceId },
        select: { id: true }
      });
      if (!existing) {
        await prisma.productPrice.create({
          data: {
            id: price.priceId,
            productId: product.productId,
            createdByUserId: price.createdByUserId,
            price: new Prisma.Decimal(price.value),
            currency: price.currency,
            createdAt: new Date(price.createdAt)
          }
        });
        priceCount += 1;
      }
    }
  }

  for (const storedRecognition of state.recognitions) {
    const existing = await prisma.recognition.findUnique({
      where: { id: storedRecognition.result.recognitionId },
      select: { id: true }
    });
    if (existing) {
      recognitionIds.add(storedRecognition.result.recognitionId);
      continue;
    }

    const originalResult = storedRecognition.result;
    const imageUrl = await copyRecognitionImage(originalResult.imageUrl, originalResult.recognitionId);
    const matchedImageUrl = imageUrlMap.get(originalResult.matchedImageUrl) || originalResult.matchedImageUrl;
    const result: RecognitionResult = {
      ...originalResult,
      imageUrl,
      matchedImageUrl
    };

    await prisma.recognition.create({
      data: {
        id: result.recognitionId,
        storeId: storedRecognition.storeId,
        userId: storedRecognition.userId,
        source: storedRecognition.source,
        status: result.status,
        imageUrl,
        matchedImageUrl,
        topProductId: productIds.has(result.topCandidate.productId)
          ? result.topCandidate.productId
          : null,
        confidence: result.topCandidate.confidence,
        matchType: result.topCandidate.matchType,
        result: asJson(result),
        queryFingerprint: storedRecognition.queryFingerprint
          ? asJson(storedRecognition.queryFingerprint)
          : undefined,
        createdAt: new Date(result.createdAt)
      }
    });
    recognitionIds.add(result.recognitionId);
    recognitionCount += 1;
  }

  for (const feedback of state.feedback || []) {
    if (!recognitionIds.has(feedback.recognitionId)) {
      console.warn(`Skipping feedback ${feedback.feedbackId}: recognition ${feedback.recognitionId} was not found`);
      continue;
    }
    const existing = await prisma.feedback.findUnique({
      where: { id: feedback.feedbackId },
      select: { id: true }
    });
    if (!existing) {
      await prisma.feedback.create({
        data: {
          id: feedback.feedbackId,
          recognitionId: feedback.recognitionId,
          userId: feedback.userId,
          type: feedback.type,
          selectedProductId: feedback.selectedProductId,
          comment: feedback.comment,
          createdAt: new Date(feedback.createdAt)
        }
      });
    }
  }

  console.log(JSON.stringify({ productCount, imageCount, priceCount, recognitionCount }));
}

async function readCatalog(): Promise<CatalogState> {
  const raw = await readFile(legacyCatalogFile, "utf8");
  const value = JSON.parse(raw) as Partial<CatalogState>;
  return {
    version: 1,
    products: Array.isArray(value.products) ? value.products : [],
    recognitions: Array.isArray(value.recognitions) ? value.recognitions : [],
    feedback: Array.isArray(value.feedback) ? value.feedback : []
  };
}

async function copyLegacyImage(image: CatalogImage, prefix: string) {
  return copyLocalImage(image.imageUrl, image.imageId, prefix);
}

async function copyRecognitionImage(imageUrl: string, recognitionId: string) {
  return copyLocalImage(imageUrl, recognitionId, "rec");
}

async function copyLocalImage(originalUrl: string, id: string, prefix: string) {
  const filename = path.basename(new URL(originalUrl).pathname);
  const buffer = await readFile(path.join(legacyUploadsDir, filename));
  const mimetype = mimeFromFilename(filename);
  const stored = await storageService.saveBuffer({ buffer, mimetype, prefix, id });
  return stored.url;
}

function mimeFromFilename(filename: string) {
  const extension = path.extname(filename).toLowerCase();
  if (extension === ".png") {
    return "image/png";
  }
  if (extension === ".webp") {
    return "image/webp";
  }
  return "image/jpeg";
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
