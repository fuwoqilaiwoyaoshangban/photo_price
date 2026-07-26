import type { RecognitionFeedback, RecognitionResult } from "../types/recognition.js";
import { AppError } from "../utils/appError.js";
import { catalogStore } from "./catalogStore.js";
import { imageFingerprintService } from "./imageFingerprintService.js";
import { storageService } from "./storageService.js";

const feedbackItems: Array<RecognitionFeedback & { recognitionId: string; createdAt: string }> = [];
const matchThreshold = Number(process.env.IMAGE_MATCH_THRESHOLD || 0.76);

export const recognitionService = {
  async create(input: {
    file: Express.Multer.File;
    storeId?: string;
    userId?: string;
    source: "camera" | "album";
  }): Promise<RecognitionResult> {
    if (!input.storeId) {
      throw new AppError(400, "STORE_ID_REQUIRED", "店铺标识不能为空");
    }
    if (!input.userId) {
      throw new AppError(400, "USER_ID_REQUIRED", "用户标识不能为空");
    }

    const fingerprint = await imageFingerprintService.create(input.file.buffer);
    const match = await catalogStore.findMatch(input.storeId, fingerprint, matchThreshold);
    if (!match) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "没有找到历史定价，请先录入商品价格");
    }

    const storedImage = await storageService.saveImage(input.file);
    const latestImage = match.product.images[match.product.images.length - 1];
    const latestPrice = match.product.prices[match.product.prices.length - 1];
    const candidate = {
      productId: match.product.productId,
      name: match.product.name,
      brand: "",
      category: "我的商品库",
      spec: "",
      confidence: match.confidence
    };

    const result: RecognitionResult = {
      recognitionId: storedImage.id,
      status: "completed",
      imageUrl: storedImage.url,
      matchedImageUrl: latestImage.imageUrl,
      topCandidate: candidate,
      price: {
        min: latestPrice.value,
        max: latestPrice.value,
        median: latestPrice.value,
        currency: "CNY",
        confidence: match.confidence,
        updatedAt: latestPrice.createdAt
      },
      priceHistory: match.product.prices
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
          name: "我的历史定价",
          price: latestPrice.value,
          url: null,
          updatedAt: latestPrice.createdAt
        }
      ],
      candidates: [candidate],
      createdAt: new Date().toISOString()
    };

    await catalogStore.saveRecognition(input.storeId, input.userId, result);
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
    feedbackItems.push({
      ...payload,
      recognitionId,
      createdAt: new Date().toISOString()
    });
  }
};
