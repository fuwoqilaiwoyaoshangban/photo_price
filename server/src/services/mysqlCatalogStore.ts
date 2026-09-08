import { Prisma } from "@prisma/client";
import { nanoid } from "nanoid";
import type {
  CatalogFeedback,
  CatalogImage,
  CatalogProduct,
  ImageFingerprint,
  StoredRecognition
} from "../types/catalog.js";
import type { CatalogMatch, CatalogStore, RegisterProductInput } from "../types/catalogStore.js";
import type { RecognitionFeedback, RecognitionResult } from "../types/recognition.js";
import { imageFingerprintService } from "./imageFingerprintService.js";
import { prisma } from "./prismaClient.js";

const productInclude = {
  images: { orderBy: { createdAt: "asc" } },
  prices: { orderBy: { createdAt: "asc" } }
} satisfies Prisma.ProductInclude;

type DbProduct = Prisma.ProductGetPayload<{ include: typeof productInclude }>;

export const mysqlCatalogStore: CatalogStore = {
  async registerProduct(input) {
    const barcodeProduct = input.barcode
      ? await prisma.product.findFirst({ where: { storeId: input.storeId, barcode: input.barcode } })
      : null;
    const visualMatch = barcodeProduct || !input.image
      ? null
      : (await this.findMatches(input.storeId, input.image.fingerprint, null, 1))[0];
    const canUseVisualMatch = visualMatch &&
      visualMatch.confidence >= input.matchThreshold &&
      (!input.barcode || !visualMatch.product.barcode);
    const existingId = barcodeProduct?.id || (canUseVisualMatch ? visualMatch.product.productId : null);

    const productId = existingId || `prod_${nanoid(12)}`;
    const priceId = `price_${nanoid(12)}`;
    const imageData = input.image ? toImageCreateInput(input.image) : undefined;

    await prisma.$transaction(async (transaction) => {
      if (existingId) {
        await transaction.product.update({
          where: { id: existingId },
          data: {
            name: input.name || undefined,
            barcode: barcodeProduct?.barcode || input.barcode || undefined,
            images: input.image ? { create: imageData } : undefined,
            prices: {
              create: {
                id: priceId,
                createdByUserId: input.userId,
                price: new Prisma.Decimal(input.price),
                currency: "CNY"
              }
            }
          }
        });
        return;
      }

      await transaction.product.create({
        data: {
          id: productId,
          storeId: input.storeId,
          createdByUserId: input.userId,
          name: input.name || "未命名商品",
          barcode: input.barcode,
          images: input.image ? { create: imageData } : undefined,
          prices: {
            create: {
              id: priceId,
              createdByUserId: input.userId,
              price: new Prisma.Decimal(input.price),
              currency: "CNY"
            }
          }
        }
      });
    });

    const product = await loadProduct(productId);
    return { product, matchedExisting: Boolean(existingId) };
  },

  async findMatches(storeId, fingerprint, barcode, limit) {
    if (barcode) {
      const barcodeProduct = await prisma.product.findFirst({
        where: { storeId, barcode },
        include: productInclude
      });
      if (barcodeProduct) {
        const product = toCatalogProduct(barcodeProduct);
        return [{
          product,
          matchedImage: product.images[product.images.length - 1],
          confidence: 1,
          matchType: "barcode"
        }];
      }
    }

    const products = await prisma.product.findMany({ where: { storeId }, include: productInclude });
    const productsWithSamples = products.filter((product) => product.images.length > 0);
    return productsWithSamples
      .map((product) => {
        const catalogProduct = toCatalogProduct(product);
        const score = imageFingerprintService.productSimilarity(
          fingerprint,
          catalogProduct.images.map((image) => image.fingerprint)
        );
        return {
          product: catalogProduct,
          matchedImage: catalogProduct.images[score.bestIndex],
          confidence: score.confidence,
          matchType: "visual" as const
        };
      })
      .sort((left, right) => right.confidence - left.confidence)
      .slice(0, limit);
  },

  async findProduct(storeId, productId) {
    const product = await prisma.product.findFirst({
      where: { id: productId, storeId },
      include: productInclude
    });
    return product ? toCatalogProduct(product) : null;
  },

  async listProducts(storeId, page, pageSize) {
    const where = { storeId };
    const [products, total] = await prisma.$transaction([
      prisma.product.findMany({
        where,
        include: productInclude,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize
      }),
      prisma.product.count({ where })
    ]);
    return { items: products.map(toCatalogProduct), total };
  },

  async findByBarcode(storeId, barcode) {
    const product = await prisma.product.findFirst({
      where: { storeId, barcode },
      include: productInclude
    });
    return product ? toCatalogProduct(product) : null;
  },

  async searchProducts(storeId, keyword, page, pageSize) {
    const normalized = keyword.trim();
    if (!normalized) {
      return { items: [], total: 0 };
    }
    const where = {
      storeId,
      OR: [
        { name: { contains: normalized } },
        { barcode: { contains: normalized } }
      ]
    };
    const [products, total] = await prisma.$transaction([
      prisma.product.findMany({
        where,
        include: productInclude,
        orderBy: { updatedAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize
      }),
      prisma.product.count({ where })
    ]);
    return { items: products.map(toCatalogProduct), total };
  },

  async saveRecognition(storeId, userId, result, queryFingerprint, source) {
    await prisma.recognition.create({
      data: {
        id: result.recognitionId,
        storeId,
        userId,
        source,
        status: result.status,
        imageUrl: result.imageUrl,
        matchedImageUrl: result.matchedImageUrl,
        topProductId: result.topCandidate.productId,
        confidence: result.topCandidate.confidence,
        matchType: result.topCandidate.matchType,
        result: asJson(result),
        queryFingerprint: queryFingerprint ? asJson(queryFingerprint) : undefined,
        createdAt: new Date(result.createdAt)
      }
    });
  },

  async findRecognition(id) {
    const record = await prisma.recognition.findUnique({ where: { id } });
    return record ? toStoredRecognition(record) : null;
  },

  async updateRecognition(id, result) {
    await prisma.recognition.update({
      where: { id },
      data: {
        status: result.status,
        matchedImageUrl: result.matchedImageUrl,
        topProductId: result.topCandidate.productId,
        confidence: result.topCandidate.confidence,
        matchType: result.topCandidate.matchType,
        result: asJson(result)
      }
    });
  },

  async addProductImage(storeId, productId, image) {
    const product = await prisma.product.findFirst({ where: { id: productId, storeId } });
    if (!product) {
      return;
    }

    const existing = await prisma.productImage.findFirst({
      where: { productId, imageUrl: image.imageUrl },
      select: { id: true }
    });
    if (existing) {
      return;
    }

    await prisma.$transaction(async (transaction) => {
      await transaction.productImage.create({ data: { productId, ...toImageCreateInput(image) } });
      await transaction.product.update({ where: { id: productId }, data: { updatedAt: new Date() } });
      const staleImages = await transaction.productImage.findMany({
        where: { productId },
        select: { id: true },
        orderBy: { createdAt: "desc" },
        skip: 12
      });
      if (staleImages.length) {
        await transaction.productImage.deleteMany({
          where: { id: { in: staleImages.map((item) => item.id) } }
        });
      }
    });
  },

  async listRecognitions(storeId, page, pageSize) {
    const where = { storeId, status: "completed" };
    const [records, total] = await prisma.$transaction([
      prisma.recognition.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * pageSize,
        take: pageSize
      }),
      prisma.recognition.count({ where })
    ]);
    return { items: records.map(toStoredRecognition), total };
  },

  async listEvaluationRecords(storeId, page, pageSize) {
    const records = await prisma.recognition.findMany({
      where: { storeId, status: "needs_confirmation" },
      include: { feedback: { orderBy: { createdAt: "asc" } } },
      orderBy: { createdAt: "desc" }
    });
    const evaluations = records.filter(
      (record) => (record.result as unknown as RecognitionResult).evaluationMode === true
    );
    const pageRecords = evaluations.slice((page - 1) * pageSize, page * pageSize);

    return {
      items: pageRecords.map((record) => ({
        record: toStoredRecognition(record),
        feedback: record.feedback.map((item) => ({
          feedbackId: item.id,
          recognitionId: item.recognitionId,
          userId: item.userId || undefined,
          type: item.type as CatalogFeedback["type"],
          selectedProductId: item.selectedProductId || undefined,
          comment: item.comment || undefined,
          createdAt: item.createdAt.toISOString()
        }))
      })),
      total: evaluations.length
    };
  },

  async saveFeedback(recognitionId, payload) {
    await prisma.feedback.create({
      data: {
        id: `feedback_${nanoid(12)}`,
        recognitionId,
        userId: payload.userId,
        type: payload.type,
        selectedProductId: payload.selectedProductId,
        comment: payload.comment
      }
    });
  }
};

async function loadProduct(productId: string) {
  const product = await prisma.product.findUnique({ where: { id: productId }, include: productInclude });
  if (!product) {
    throw new Error(`Product ${productId} was not found after persistence`);
  }
  return toCatalogProduct(product);
}

function toImageCreateInput(image: CatalogImage) {
  return {
    id: image.imageId,
    source: image.source,
    imageUrl: image.imageUrl,
    differenceHash: image.fingerprint.differenceHash,
    colorVector: asJson(image.fingerprint.colorVector),
    centerDifferenceHash: image.fingerprint.centerDifferenceHash,
    centerColorVector: asJson(image.fingerprint.centerColorVector),
    createdAt: new Date(image.createdAt)
  };
}

function toCatalogProduct(product: DbProduct): CatalogProduct {
  return {
    productId: product.id,
    storeId: product.storeId,
    createdByUserId: product.createdByUserId,
    name: product.name,
    barcode: product.barcode || undefined,
    images: product.images.map((image) => ({
      imageId: image.id,
      imageUrl: image.imageUrl,
      fingerprint: {
        differenceHash: image.differenceHash,
        colorVector: toNumberArray(image.colorVector),
        centerDifferenceHash: image.centerDifferenceHash,
        centerColorVector: toNumberArray(image.centerColorVector)
      },
      source: image.source === "album" ? "album" : "camera",
      createdAt: image.createdAt.toISOString()
    })),
    prices: product.prices.map((price) => ({
      priceId: price.id,
      createdByUserId: price.createdByUserId,
      value: price.price.toNumber(),
      currency: "CNY",
      createdAt: price.createdAt.toISOString()
    })),
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString()
  };
}

function toStoredRecognition(record: {
  storeId: string;
  userId: string;
  source: string | null;
  result: Prisma.JsonValue;
  queryFingerprint: Prisma.JsonValue | null;
}): StoredRecognition {
  return {
    storeId: record.storeId,
    userId: record.userId,
    source: record.source === "album" ? "album" : "camera",
    queryFingerprint: record.queryFingerprint
      ? (record.queryFingerprint as unknown as ImageFingerprint)
      : undefined,
    result: record.result as unknown as RecognitionResult
  };
}

function toNumberArray(value: Prisma.JsonValue): number[] {
  return Array.isArray(value) ? value.map(Number) : [];
}

function asJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}
