import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { authContext } from "../middleware/auth.js";
import { recognitionService } from "../services/recognitionService.js";

const historyQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20)
});

const feedbackSchema = z.object({
  type: z.enum([
    "wrong_product",
    "wrong_price",
    "unclear_image",
    "evaluation_correct",
    "evaluation_wrong",
    "evaluation_unknown"
  ]).default("wrong_product"),
  selectedProductId: z.string().optional(),
  comment: z.string().max(500).optional()
});

const confirmationSchema = z.object({
  productId: z.string().trim().min(1, "商品标识不能为空")
});

export async function createRecognition(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.file) {
      res.status(400).json({ error: { code: "IMAGE_REQUIRED", message: "请上传商品图片" } });
      return;
    }

    const context = authContext(req);
    const source = req.body.source === "album" ? "album" : "camera";
    const result = await recognitionService.create({
      file: req.file,
      storeId: context.storeId,
      userId: context.userId,
      source,
      evaluationMode: req.body.evaluationMode === "true",
      cropApplied: req.body.cropApplied === "true"
    });

    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function getRecognition(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await recognitionService.findById(req.params.id, authContext(req).storeId);
    if (!result) {
      res.status(404).json({ error: { code: "NOT_FOUND", message: "识别记录不存在" } });
      return;
    }

    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function confirmRecognition(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = confirmationSchema.parse(req.body);
    const context = authContext(req);
    const result = await recognitionService.confirm({
      recognitionId: req.params.id,
      productId: payload.productId,
      storeId: context.storeId,
      userId: context.userId
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function getRecognitionHistory(req: Request, res: Response, next: NextFunction) {
  try {
    const query = historyQuerySchema.parse(req.query);
    const result = await recognitionService.history({ ...query, storeId: authContext(req).storeId });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function getRecognitionEvaluations(req: Request, res: Response, next: NextFunction) {
  try {
    const query = historyQuerySchema.parse(req.query);
    const result = await recognitionService.evaluations({ ...query, storeId: authContext(req).storeId });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function submitFeedback(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = feedbackSchema.parse(req.body);
    const context = authContext(req);
    await recognitionService.feedback(req.params.id, context.storeId, {
      ...payload,
      userId: context.userId
    });
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}
