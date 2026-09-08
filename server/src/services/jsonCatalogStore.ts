import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { catalogDataFile } from "../config/paths.js";
import { uploadsDir } from "../config/paths.js";
import type {
  CatalogImage,
  CatalogProduct,
  CatalogState,
  ImageFingerprint,
} from "../types/catalog.js";
import type { RecognitionResult } from "../types/recognition.js";
import type { CatalogStore } from "../types/catalogStore.js";
import { imageFingerprintService } from "./imageFingerprintService.js";

const emptyState = (): CatalogState => ({
  version: 1,
  products: [],
  recognitions: [],
  feedback: []
});
let statePromise: Promise<CatalogState> | null = null;
let operationQueue: Promise<unknown> = Promise.resolve();

export const jsonCatalogStore: CatalogStore = {
  async registerProduct(input: {
    storeId: string;
    userId: string;
    name?: string;
    price: number;
    barcode?: string;
    image?: CatalogImage;
    matchThreshold: number;
  }) {
    return mutate((state) => {
      const now = new Date().toISOString();
      const barcodeMatch = input.barcode
        ? state.products.find(
            (product) => product.storeId === input.storeId && product.barcode === input.barcode
          )
        : undefined;
      const visualMatch = input.image
        ? findVisualMatches(state.products, input.storeId, input.image.fingerprint)[0]
        : undefined;
      const visualCanUpdateBarcodeProduct =
        visualMatch && (!input.barcode || !visualMatch.product.barcode);
      const existing =
        barcodeMatch ||
        (visualCanUpdateBarcodeProduct && visualMatch.confidence >= input.matchThreshold
          ? visualMatch.product
          : null);

      if (existing) {
        existing.name = input.name || existing.name;
        existing.barcode = existing.barcode || input.barcode;
        if (input.image) {
          existing.images.push(input.image);
          existing.images = existing.images.slice(-12);
        }
        existing.prices.push({
          priceId: `price_${nanoid(12)}`,
          createdByUserId: input.userId,
          value: input.price,
          currency: "CNY",
          createdAt: now
        });
        existing.updatedAt = now;
        return { product: existing, matchedExisting: true };
      }

      const product: CatalogProduct = {
        productId: `prod_${nanoid(12)}`,
        storeId: input.storeId,
        createdByUserId: input.userId,
        name: input.name || "未命名商品",
        barcode: input.barcode,
        images: input.image ? [input.image] : [],
        prices: [
          {
            priceId: `price_${nanoid(12)}`,
            createdByUserId: input.userId,
            value: input.price,
            currency: "CNY",
            createdAt: now
          }
        ],
        createdAt: now,
        updatedAt: now
      };

      state.products.push(product);
      return { product, matchedExisting: false };
    });
  },

  async findByBarcode(storeId: string, barcode: string) {
    const state = await snapshot();
    return state.products.find(
      (product) => product.storeId === storeId && product.barcode === barcode
    ) || null;
  },

  async searchProducts(storeId: string, keyword: string, page: number, pageSize: number) {
    const state = await snapshot();
    const normalized = keyword.trim().toLowerCase();
    const products = state.products
      .filter((product) => {
        if (product.storeId !== storeId || !normalized) {
          return false;
        }
        const name = (product.name || "").toLowerCase();
        const barcode = (product.barcode || "").toLowerCase();
        return name.includes(normalized) || barcode.includes(normalized);
      })
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));

    return {
      items: products.slice((page - 1) * pageSize, page * pageSize),
      total: products.length
    };
  },

  async findMatches(
    storeId: string,
    fingerprint: ImageFingerprint,
    barcode: string | null,
    limit: number
  ) {
    const state = await snapshot();
    const barcodeMatch = barcode
      ? state.products.find((product) => product.storeId === storeId && product.barcode === barcode)
      : undefined;

    if (barcodeMatch) {
      return [{
        product: barcodeMatch,
        matchedImage: barcodeMatch.images[barcodeMatch.images.length - 1],
        confidence: 1,
        matchType: "barcode" as const
      }];
    }

    return findVisualMatches(state.products, storeId, fingerprint).slice(0, limit);
  },

  async findProduct(storeId: string, productId: string) {
    const state = await snapshot();
    return state.products.find(
      (product) => product.storeId === storeId && product.productId === productId
    ) || null;
  },

  async listProducts(storeId: string, page: number, pageSize: number) {
    const state = await snapshot();
    const products = state.products
      .filter((product) => product.storeId === storeId)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));

    return {
      items: products.slice((page - 1) * pageSize, page * pageSize),
      total: products.length
    };
  },

  async saveRecognition(
    storeId: string,
    userId: string,
    result: RecognitionResult,
    queryFingerprint?: ImageFingerprint,
    source?: "camera" | "album"
  ) {
    await mutate((state) => {
      state.recognitions.push({ storeId, userId, result, queryFingerprint, source });
      if (state.recognitions.length > 2000) {
        state.recognitions = state.recognitions.slice(-2000);
      }
    });
  },

  async findRecognition(id: string) {
    const state = await snapshot();
    return state.recognitions.find((item) => item.result.recognitionId === id) || null;
  },

  async updateRecognition(id: string, result: RecognitionResult) {
    await mutate((state) => {
      const record = state.recognitions.find((item) => item.result.recognitionId === id);
      if (record) {
        record.result = result;
      }
    });
  },

  async addProductImage(storeId: string, productId: string, image: CatalogImage) {
    await mutate((state) => {
      const product = state.products.find(
        (item) => item.storeId === storeId && item.productId === productId
      );
      if (!product || product.images.some((item) => item.imageUrl === image.imageUrl)) {
        return;
      }
      product.images.push(image);
      product.images = product.images.slice(-12);
      product.updatedAt = new Date().toISOString();
    });
  },

  async listRecognitions(storeId: string, page: number, pageSize: number) {
    const state = await snapshot();
    const records = state.recognitions
      .filter((item) => item.storeId === storeId && item.result.status === "completed")
      .sort((left, right) => right.result.createdAt.localeCompare(left.result.createdAt));

    return {
      items: records.slice((page - 1) * pageSize, page * pageSize),
      total: records.length
    };
  },

  async listEvaluationRecords(storeId: string, page: number, pageSize: number) {
    const state = await snapshot();
    const records = state.recognitions
      .filter((item) => item.storeId === storeId && item.result.evaluationMode)
      .sort((left, right) => right.result.createdAt.localeCompare(left.result.createdAt));
    const pageRecords = records.slice((page - 1) * pageSize, page * pageSize);

    return {
      items: pageRecords.map((record) => ({
        record,
        feedback: state.feedback.filter(
          (item) => item.recognitionId === record.result.recognitionId
        )
      })),
      total: records.length
    };
  },

  async saveFeedback(recognitionId, payload) {
    await mutate((state) => {
      state.feedback.push({
        feedbackId: `feedback_${nanoid(12)}`,
        recognitionId,
        ...payload,
        createdAt: new Date().toISOString()
      });
    });
  }
};

function findVisualMatches(
  products: CatalogProduct[],
  storeId: string,
  fingerprint: ImageFingerprint
): Array<{
  product: CatalogProduct;
  matchedImage: CatalogImage;
  confidence: number;
  matchType: "visual";
}> {
  return products
    .filter((product) => product.storeId === storeId && product.images.length > 0)
    .map((product) => {
      const score = imageFingerprintService.productSimilarity(
        fingerprint,
        product.images.map((image) => image.fingerprint)
      );
      return {
        product,
        matchedImage: product.images[score.bestIndex],
        confidence: score.confidence,
        matchType: "visual" as const
      };
    })
    .sort((left, right) => right.confidence - left.confidence);
}

async function snapshot() {
  await operationQueue;
  return loadState();
}

async function mutate<T>(callback: (state: CatalogState) => T | Promise<T>): Promise<T> {
  const operation = operationQueue.then(async () => {
    const state = await loadState();
    const result = await callback(state);
    await persistState(state);
    return result;
  });

  operationQueue = operation.catch(() => undefined);
  return operation;
}

async function loadState() {
  if (!statePromise) {
    statePromise = readState();
  }
  return statePromise;
}

async function readState(): Promise<CatalogState> {
  try {
    const raw = await readFile(catalogDataFile, "utf8");
    const value = JSON.parse(raw) as Partial<CatalogState>;
    const state: CatalogState = {
      version: 1,
      products: Array.isArray(value.products) ? value.products : [],
      recognitions: Array.isArray(value.recognitions) ? value.recognitions : [],
      feedback: Array.isArray(value.feedback) ? value.feedback : []
    };
    const migrated = await migrateLegacyFingerprints(state);
    if (migrated) {
      await persistState(state);
    }
    return state;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return emptyState();
    }
    throw error;
  }
}

async function persistState(state: CatalogState) {
  await mkdir(path.dirname(catalogDataFile), { recursive: true });
  await writeFile(catalogDataFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

async function migrateLegacyFingerprints(state: CatalogState) {
  let migrated = false;
  const publicBaseUrl = process.env.PUBLIC_BASE_URL || "http://localhost:3000";

  for (const product of state.products) {
    for (const image of product.images) {
      const normalizedUrl = normalizeLocalImageUrl(image.imageUrl, publicBaseUrl);
      if (normalizedUrl !== image.imageUrl) {
        image.imageUrl = normalizedUrl;
        migrated = true;
      }
      if (image.fingerprint.centerDifferenceHash && image.fingerprint.centerColorVector) {
        continue;
      }

      try {
        const filename = path.basename(new URL(image.imageUrl).pathname);
        const buffer = await readFile(path.join(uploadsDir, filename));
        image.fingerprint = await imageFingerprintService.create(buffer);
        migrated = true;
      } catch (_error) {
        // Cloud or missing legacy images continue using their compatible global fingerprint.
      }
    }
  }

  for (const record of state.recognitions) {
    const imageUrl = normalizeLocalImageUrl(record.result.imageUrl, publicBaseUrl);
    const matchedImageUrl = normalizeLocalImageUrl(record.result.matchedImageUrl, publicBaseUrl);
    if (imageUrl !== record.result.imageUrl || matchedImageUrl !== record.result.matchedImageUrl) {
      record.result.imageUrl = imageUrl;
      record.result.matchedImageUrl = matchedImageUrl;
      migrated = true;
    }
  }

  return migrated;
}

function normalizeLocalImageUrl(imageUrl: string, publicBaseUrl: string) {
  try {
    const url = new URL(imageUrl);
    const configuredUrl = new URL(publicBaseUrl);
    const legacyHosts = new Set([
      "localhost",
      "127.0.0.1",
      "82.156.80.86",
      configuredUrl.hostname
    ]);
    if (!legacyHosts.has(url.hostname)) {
      return imageUrl;
    }
    return `${publicBaseUrl.replace(/\/$/, "")}${url.pathname}`;
  } catch (_error) {
    return imageUrl;
  }
}
