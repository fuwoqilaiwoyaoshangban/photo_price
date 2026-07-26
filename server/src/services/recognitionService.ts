import type { RecognitionFeedback, RecognitionResult } from "../types/recognition.js";
import { priceService } from "./priceService.js";
import { storageService } from "./storageService.js";
import { visionService } from "./visionService.js";

const results = new Map<string, RecognitionResult>();
const feedbackItems: Array<RecognitionFeedback & { recognitionId: string; createdAt: string }> = [];

export const recognitionService = {
  async create(input: {
    file: Express.Multer.File;
    userId?: string;
    source: "camera" | "album";
  }): Promise<RecognitionResult> {
    const storedImage = await storageService.saveImage(input.file);
    const vision = await visionService.recognize(input.file);
    const price = await priceService.estimate(vision.topCandidate);

    const result: RecognitionResult = {
      recognitionId: storedImage.id,
      status: "completed",
      imageUrl: storedImage.url,
      topCandidate: vision.topCandidate,
      price: price.price,
      sources: price.sources,
      candidates: vision.candidates,
      createdAt: new Date().toISOString()
    };

    results.set(result.recognitionId, result);
    return result;
  },

  async findById(id: string): Promise<RecognitionResult | null> {
    return results.get(id) || null;
  },

  async history(input: { userId: string; page: number; pageSize: number }) {
    const items = Array.from(results.values())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice((input.page - 1) * input.pageSize, input.page * input.pageSize)
      .map((item) => ({
        recognitionId: item.recognitionId,
        thumbnailUrl: item.imageUrl,
        productName: item.topCandidate.name,
        priceRange: `${item.price.min.toFixed(2)}-${item.price.max.toFixed(2)}`,
        createdAt: item.createdAt
      }));

    return {
      items,
      page: input.page,
      pageSize: input.pageSize,
      total: results.size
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
