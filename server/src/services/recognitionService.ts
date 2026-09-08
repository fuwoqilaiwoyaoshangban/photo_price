import type { RecognitionFeedback, RecognitionResult, ProductCandidate } from "../types/recognition.js";
import type { CatalogImage } from "../types/catalog.js";
import { AppError } from "../utils/appError.js";
import { barcodeService } from "./barcodeService.js";
import { catalogStore } from "./catalogStore.js";
import { imageFingerprintService } from "./imageFingerprintService.js";
import { storageService } from "./storageService.js";

const candidateLimit = 5;
const configuredCandidateThreshold = Number(process.env.CANDIDATE_MATCH_THRESHOLD || 0.76);
const candidateMatchThreshold = Number.isFinite(configuredCandidateThreshold)
  ? Math.min(1, Math.max(0, configuredCandidateThreshold))
  : 0.76;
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
    evaluationMode?: boolean;
    cropApplied?: boolean;
  }): Promise<RecognitionResult> {
    const { storeId, userId } = assertContext(input.storeId, input.userId);
    const fingerprint = await imageFingerprintService.create(input.file.buffer);
    const barcode = await barcodeService.detect(input.file.buffer);
    const matches = await catalogStore.findMatches(storeId, fingerprint, barcode, candidateLimit);
    const eligibleMatches = matches.filter(
      (match) => match.matchType === "barcode" || match.confidence >= candidateMatchThreshold
    );

    if (input.evaluationMode) {
      if (!matches.length) {
        throw new AppError(409, "EVALUATION_CATALOG_EMPTY", "请先录入至少一个商品再开始识别评测");
      }

      const storedImage = await storageService.saveImage(input.file, "evaluation");
      const predictedStatus = eligibleMatches.length
        ? recognitionStatus(eligibleMatches)
        : null;
      const evaluationOutcome = !predictedStatus
        ? "not_found"
        : predictedStatus === "completed"
          ? "auto_match"
          : "needs_confirmation";
      const result = createResult(
        storedImage.id,
        storedImage.url,
        matches[0],
        matches,
        "needs_confirmation",
        undefined,
        {
          evaluationMode: true,
          evaluationOutcome,
          cropApplied: Boolean(input.cropApplied)
        }
      );
      await catalogStore.saveRecognition(storeId, userId, result, fingerprint, input.source);
      return result;
    }

    if (!eligibleMatches.length) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "没有找到历史定价，请先录入商品价格");
    }

    const storedImage = await storageService.saveImage(input.file);
    const topMatch = eligibleMatches[0];
    const status = recognitionStatus(eligibleMatches);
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
    if (record.result.evaluationMode) {
      throw new AppError(400, "EVALUATION_CONFIRM_FORBIDDEN", "评测记录只能标注，不能加入商品样本");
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

  async findById(id: string, storeId: string): Promise<RecognitionResult | null> {
    const record = await catalogStore.findRecognition(id);
    return record?.storeId === storeId ? record.result : null;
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

  async feedback(recognitionId: string, storeId: string, payload: RecognitionFeedback) {
    const record = await catalogStore.findRecognition(recognitionId);
    if (!record || record.storeId !== storeId) {
      throw new AppError(404, "RECOGNITION_NOT_FOUND", "识别记录不存在或不属于当前店铺");
    }

    const isEvaluationFeedback = [
      "evaluation_correct",
      "evaluation_wrong",
      "evaluation_unknown"
    ].includes(payload.type);
    if (isEvaluationFeedback && !record.result.evaluationMode) {
      throw new AppError(400, "NOT_EVALUATION_RECORD", "该识别记录不是评测记录");
    }
    if (payload.type === "evaluation_wrong") {
      if (!payload.selectedProductId) {
        throw new AppError(400, "EXPECTED_PRODUCT_REQUIRED", "请选择照片中的正确商品");
      }
      const product = await catalogStore.findProduct(record.storeId, payload.selectedProductId);
      if (!product) {
        throw new AppError(404, "PRODUCT_NOT_FOUND", "正确商品不存在或不属于当前店铺");
      }
    }
    if (payload.type === "evaluation_correct") {
      if (!payload.selectedProductId) {
        throw new AppError(400, "EXPECTED_PRODUCT_REQUIRED", "首选正确标注必须包含首选商品");
      }
      if (payload.selectedProductId !== record.result.topCandidate.productId) {
        throw new AppError(400, "PREDICTED_PRODUCT_MISMATCH", "首选正确标注必须对应当前首选商品");
      }
    }
    if (
      payload.type === "evaluation_wrong" &&
      payload.selectedProductId === record.result.topCandidate.productId
    ) {
      throw new AppError(400, "USE_CORRECT_LABEL", "实际商品与首选一致时请标记首选商品正确");
    }

    await catalogStore.saveFeedback(recognitionId, payload);
  },

  async evaluations(input: { storeId: string; page: number; pageSize: number }) {
    const records = await catalogStore.listEvaluationRecords(input.storeId, 1, 10000);
    const items = records.items.map(({ record, feedback }) => {
      const latestLabel = feedback
        .filter((item) => [
          "evaluation_correct",
          "evaluation_wrong",
          "evaluation_unknown",
          "unclear_image"
        ].includes(item.type))
        .at(-1);
      const result = record.result;
      return {
        recognitionId: result.recognitionId,
        imageUrl: result.imageUrl,
        matchedImageUrl: result.matchedImageUrl,
        predictedProductId: result.topCandidate.productId,
        predictedProductName: result.topCandidate.name,
        confidence: result.topCandidate.confidence,
        outcome: result.evaluationOutcome,
        cropApplied: Boolean(result.cropApplied),
        candidates: result.candidates,
        label: latestLabel?.type || null,
        expectedProductId: latestLabel?.selectedProductId || null,
        createdAt: result.createdAt
      };
    });
    const summary = summarizeEvaluations(items);
    const start = (input.page - 1) * input.pageSize;

    return {
      items: items.slice(start, start + input.pageSize),
      summary,
      page: input.page,
      pageSize: input.pageSize,
      total: items.length
    };
  }
};

function recognitionStatus(matches: Match[]): "needs_confirmation" | "completed" {
  const topMatch = matches[0];
  const runnerUp = matches[1];
  const hasClearLead = !runnerUp || topMatch.confidence - runnerUp.confidence >= autoMatchMargin;
  return topMatch.matchType === "barcode" ||
    (topMatch.confidence >= autoMatchThreshold && hasClearLead)
    ? "completed"
    : "needs_confirmation";
}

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
  createdAt = new Date().toISOString(),
  metadata: Pick<
    RecognitionResult,
    "evaluationMode" | "evaluationOutcome" | "cropApplied"
  > = {}
): RecognitionResult {
  const topProduct = topMatch.product;
  const latestPrice = topProduct.prices[topProduct.prices.length - 1];
  const topCandidate = toCandidate(topMatch);

  return {
    recognitionId,
    status,
    imageUrl,
    matchedImageUrl: topMatch.matchedImage?.imageUrl || '',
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
    ...metadata,
    createdAt
  };
}

function summarizeEvaluations(items: Array<{
  outcome?: RecognitionResult["evaluationOutcome"];
  label: string | null;
  expectedProductId: string | null;
  candidates: ProductCandidate[];
}>) {
  let decisionCorrect = 0;
  let decisionWrong = 0;
  let existingProductTests = 0;
  let top1Correct = 0;
  let candidateCovered = 0;
  let unknownTests = 0;
  let unknownRejected = 0;
  let unclear = 0;
  let labeled = 0;

  for (const item of items) {
    if (!item.label) {
      continue;
    }
    labeled += 1;
    if (item.label === "unclear_image") {
      unclear += 1;
      continue;
    }
    if (item.label === "evaluation_correct") {
      existingProductTests += 1;
      top1Correct += 1;
      candidateCovered += 1;
      if (item.outcome === "not_found") {
        decisionWrong += 1;
      } else {
        decisionCorrect += 1;
      }
      continue;
    }
    if (item.label === "evaluation_wrong") {
      existingProductTests += 1;
      if (
        item.expectedProductId &&
        item.candidates.some((candidate) => candidate.productId === item.expectedProductId)
      ) {
        candidateCovered += 1;
      }
      decisionWrong += 1;
      continue;
    }
    if (item.label === "evaluation_unknown") {
      unknownTests += 1;
      if (item.outcome === "not_found") {
        unknownRejected += 1;
        decisionCorrect += 1;
      } else {
        decisionWrong += 1;
      }
    }
  }

  const judged = decisionCorrect + decisionWrong;
  return {
    total: items.length,
    labeled,
    unlabeled: items.length - labeled,
    unclear,
    decisionCorrect,
    decisionWrong,
    decisionAccuracy: judged ? Number((decisionCorrect / judged).toFixed(4)) : null,
    existingProductTests,
    top1Correct,
    top1Wrong: existingProductTests - top1Correct,
    top1Accuracy: existingProductTests
      ? Number((top1Correct / existingProductTests).toFixed(4))
      : null,
    candidateCovered,
    candidateMissed: existingProductTests - candidateCovered,
    candidateRecall: existingProductTests
      ? Number((candidateCovered / existingProductTests).toFixed(4))
      : null,
    unknownTests,
    unknownRejected,
    unknownRejectionRate: unknownTests
      ? Number((unknownRejected / unknownTests).toFixed(4))
      : null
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
