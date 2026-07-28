import type { RecognitionFeedback, RecognitionResult, ProductCandidate } from "../types/recognition.js";
import type { CatalogImage } from "../types/catalog.js";
import { AppError } from "../utils/appError.js";
import { barcodeService } from "./barcodeService.js";
import { catalogStore } from "./catalogStore.js";
import { imageFingerprintService } from "./imageFingerprintService.js";
import { storageService } from "./storageService.js";

const minimumVisualCandidateThreshold = 0.76;
const configuredCandidateThreshold = Number(
  process.env.CANDIDATE_MATCH_THRESHOLD || minimumVisualCandidateThreshold
);
const candidateMatchThreshold = Number.isFinite(configuredCandidateThreshold)
  ? Math.max(minimumVisualCandidateThreshold, configuredCandidateThreshold)
  : minimumVisualCandidateThreshold;
const configuredAutoMatchThreshold = Number(process.env.AUTO_MATCH_THRESHOLD || 0.82);
const autoMatchThreshold = Number.isFinite(configuredAutoMatchThreshold)
  ? Math.max(candidateMatchThreshold, configuredAutoMatchThreshold)
  : Math.max(candidateMatchThreshold, 0.82);
const configuredAutoMatchMargin = Number(process.env.AUTO_MATCH_MIN_MARGIN || 0.03);
const autoMatchMargin = Number.isFinite(configuredAutoMatchMargin)
  ? Math.max(0, configuredAutoMatchMargin)
  : 0.03;

export const recognitionService = {
  async create(input: {
    file: Express.Multer.File;
    storeId?: string;
    userId?: string;
    source: "camera" | "album";
  }): Promise<RecognitionResult> {
    const { storeId, userId } = assertContext(input.storeId, input.userId);
    const fingerprint = await imageFingerprintService.create(input.file.buffer);
    const barcode = await barcodeService.detect(input.file.buffer);
    const matches = await catalogStore.findMatches(storeId, fingerprint, barcode, 3);
    const eligibleMatches = matches.filter(
      (match) => match.matchType === "barcode" || match.confidence >= candidateMatchThreshold
    );

    if (!eligibleMatches.length) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "没有找到历史定价，请先录入商品价格");
    }

    const storedImage = await storageService.saveImage(input.file);
    const topMatch = eligibleMatches[0];
    const runnerUp = eligibleMatches[1];
    const hasClearLead = !runnerUp || topMatch.confidence - runnerUp.confidence >= autoMatchMargin;
    const status =
      topMatch.matchType === "barcode" ||
      (topMatch.confidence >= autoMatchThreshold && hasClearLead)
        ? "completed"
        : "needs_confirmation";
    const result = createResult(
      storedImage.id,
      storedImage.url,
      topMatch,
      eligibleMatches,
      status
    );

    await catalogStore.saveRecognition(storeId, userId, result, fingerprint, input.source);
    return result;
  },

  async confirm(input: {
    recognitionId: string;
    storeId: string;
    userId: string;
    productId: string;
  }) {
    const record = await catalogStore.findRecognition(input.recognitionId);
    if (!record || record.storeId !== input.storeId) {
      throw new AppError(404, "RECOGNITION_NOT_FOUND", "识别记录不存在或不属于当前店铺");
    }

    const product = await catalogStore.findProduct(input.storeId, input.productId);
    if (!product) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "候选商品不存在或不属于当前店铺");
    }

    const previousCandidate = record.result.candidates.find(
      (candidate) => candidate.productId === product.productId
    );
    if (record.result.status !== "needs_confirmation" || !previousCandidate) {
      throw new AppError(400, "INVALID_CANDIDATE", "只能确认当前识别结果中的候选商品");
    }
    const match = {
      product,
      matchedImage: product.images[product.images.length - 1],
      confidence: previousCandidate.confidence,
      matchType: "manual_confirmation" as const
    };
    const result = createResult(
      record.result.recognitionId,
      record.result.imageUrl,
      match,
      [match],
      "completed",
      record.result.createdAt
    );

    await catalogStore.updateRecognition(input.recognitionId, result);
    if (record.queryFingerprint) {
      await catalogStore.addProductImage(input.storeId, product.productId, {
        imageId: record.result.recognitionId,
        imageUrl: record.result.imageUrl,
        fingerprint: record.queryFingerprint,
        source: record.source || "camera",
        createdAt: new Date().toISOString()
      });
    }
    return result;
  },

  async findById(id: string): Promise<RecognitionResult | null> {
    const record = await catalogStore.findRecognition(id);
    return record?.result || null;
  },

  async history(input: { storeId: string; page: number; pageSize: number }) {
    const records = await catalogStore.listRecognitions(input.storeId, input.page, input.pageSize);
    const items = records.items.map(({ result: item }) => ({
      recognitionId: item.recognitionId,
      thumbnailUrl: item.imageUrl,
      productName: item.topCandidate.name,
      price: item.price.median,
      createdAt: item.createdAt
    }));

    return {
      items,
      page: input.page,
      pageSize: input.pageSize,
      total: records.total
    };
  },

  async feedback(recognitionId: string, payload: RecognitionFeedback) {
    await catalogStore.saveFeedback(recognitionId, payload);
  }
};

function assertContext(storeId?: string, userId?: string) {
  if (!storeId) {
    throw new AppError(400, "STORE_ID_REQUIRED", "店铺标识不能为空");
  }
  if (!userId) {
    throw new AppError(400, "USER_ID_REQUIRED", "用户标识不能为空");
  }
  return { storeId, userId };
}

function createResult(
  recognitionId: string,
  imageUrl: string,
  topMatch: Match,
  matches: Match[],
  status: "needs_confirmation" | "completed",
  createdAt = new Date().toISOString()
): RecognitionResult {
  const topProduct = topMatch.product;
  const latestPrice = topProduct.prices[topProduct.prices.length - 1];
  const topCandidate = toCandidate(topMatch);

  return {
    recognitionId,
    status,
    imageUrl,
    matchedImageUrl: topMatch.matchedImage.imageUrl,
    topCandidate,
    price: {
      min: latestPrice.value,
      max: latestPrice.value,
      median: latestPrice.value,
      currency: "CNY",
      confidence: topMatch.confidence,
      updatedAt: latestPrice.createdAt
    },
    priceHistory: topProduct.prices
      .slice(-10)
      .reverse()
      .map((item) => ({
        price: item.value,
        currency: item.currency,
        createdByUserId: item.createdByUserId,
        createdAt: item.createdAt
      })),
    sources: [
      {
        name: topMatch.matchType === "barcode" ? "店铺条码定价" : "店铺历史定价",
        price: latestPrice.value,
        url: null,
        updatedAt: latestPrice.createdAt
      }
    ],
    candidates: matches.map(toCandidate),
    createdAt
  };
}

function toCandidate(match: Match): ProductCandidate {
  const latestPrice = match.product.prices[match.product.prices.length - 1];
  return {
    productId: match.product.productId,
    name: match.product.name,
    brand: "",
    category: "我的商品库",
    spec: "",
    confidence: match.confidence,
    price: latestPrice.value,
    barcode: match.product.barcode,
    matchType: match.matchType
  };
}

type Match = Awaited<ReturnType<typeof catalogStore.findMatches>>[number] | {
  product: Awaited<ReturnType<typeof catalogStore.findProduct>> & NonNullable<unknown>;
  matchedImage: CatalogImage;
  confidence: number;
  matchType: "manual_confirmation";
};
