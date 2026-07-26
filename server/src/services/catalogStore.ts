import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { catalogDataFile } from "../config/paths.js";
import type {
  CatalogImage,
  CatalogProduct,
  CatalogState,
  ImageFingerprint,
} from "../types/catalog.js";
import type { RecognitionResult } from "../types/recognition.js";
import { imageFingerprintService } from "./imageFingerprintService.js";

const emptyState = (): CatalogState => ({ version: 1, products: [], recognitions: [] });
let statePromise: Promise<CatalogState> | null = null;
let operationQueue: Promise<unknown> = Promise.resolve();

export const catalogStore = {
  async registerProduct(input: {
    storeId: string;
    userId: string;
    name?: string;
    price: number;
    image: CatalogImage;
    matchThreshold: number;
  }) {
    return mutate((state) => {
      const now = new Date().toISOString();
      const match = findBestMatch(state.products, input.storeId, input.image.fingerprint);
      const existing = match && match.confidence >= input.matchThreshold ? match.product : null;

      if (existing) {
        existing.name = input.name || existing.name;
        existing.images.push(input.image);
        existing.images = existing.images.slice(-12);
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
        images: [input.image],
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

  async findMatch(storeId: string, fingerprint: ImageFingerprint, threshold: number) {
    const state = await snapshot();
    const match = findBestMatch(state.products, storeId, fingerprint);
    return match && match.confidence >= threshold ? match : null;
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

  async saveRecognition(storeId: string, userId: string, result: RecognitionResult) {
    await mutate((state) => {
      state.recognitions.push({ storeId, userId, result });
      if (state.recognitions.length > 2000) {
        state.recognitions = state.recognitions.slice(-2000);
      }
    });
  },

  async findRecognition(id: string) {
    const state = await snapshot();
    return state.recognitions.find((item) => item.result.recognitionId === id) || null;
  },

  async listRecognitions(storeId: string, page: number, pageSize: number) {
    const state = await snapshot();
    const records = state.recognitions
      .filter((item) => item.storeId === storeId)
      .sort((left, right) => right.result.createdAt.localeCompare(left.result.createdAt));

    return {
      items: records.slice((page - 1) * pageSize, page * pageSize),
      total: records.length
    };
  }
};

function findBestMatch(
  products: CatalogProduct[],
  storeId: string,
  fingerprint: ImageFingerprint
): { product: CatalogProduct; confidence: number } | null {
  let bestMatch: { product: CatalogProduct; confidence: number } | null = null;

  for (const product of products) {
    if (product.storeId !== storeId) {
      continue;
    }

    const confidence = product.images.reduce(
      (best, image) => Math.max(best, imageFingerprintService.similarity(fingerprint, image.fingerprint)),
      0
    );

    if (!bestMatch || confidence > bestMatch.confidence) {
      bestMatch = { product, confidence };
    }
  }

  return bestMatch;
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
    return {
      version: 1,
      products: Array.isArray(value.products) ? value.products : [],
      recognitions: Array.isArray(value.recognitions) ? value.recognitions : []
    };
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
