import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { recognitionService } from "../services/recognitionService.js";

const historyQuerySchema = z.object({
  storeId: z.string().trim().min(1, "店铺标识不能为空"),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20)
});

const feedbackSchema = z.object({
  userId: z.string().optional(),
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
  storeId: z.string().trim().min(1, "店铺标识不能为空"),
  userId: z.string().trim().min(1, "用户标识不能为空"),
  productId: z.string().trim().min(1, "商品标识不能为空")
});

export async function createRecognition(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.file) {
      res.status(400).json({ error: { code: "IMAGE_REQUIRED", message: "请上传商品图片" } });
      return;
    }

    const storeId = typeof req.body.storeId === "string" ? req.body.storeId : undefined;
    const userId = typeof req.body.userId === "string" ? req.body.userId : undefined;
    const source = req.body.source === "album" ? "album" : "camera";
    const result = await recognitionService.create({
      file: req.file,
      storeId,
      userId,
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
    const result = await recognitionService.findById(req.params.id);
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
    const result = await recognitionService.confirm({
      recognitionId: req.params.id,
      ...payload
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function getRecognitionHistory(req: Request, res: Response, next: NextFunction) {
  try {
    const query = historyQuerySchema.parse(req.query);
    const result = await recognitionService.history(query);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function getRecognitionEvaluations(req: Request, res: Response, next: NextFunction) {
  try {
    const query = historyQuerySchema.parse(req.query);
    const result = await recognitionService.evaluations(query);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function submitFeedback(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = feedbackSchema.parse(req.body);
    await recognitionService.feedback(req.params.id, payload);
    res.json({ ok: true });
  } catch (error) {
    next(error);
  }
}
