import type { Request, Response } from "express";
import { z } from "zod";
import { recognitionService } from "../services/recognitionService.js";

const historyQuerySchema = z.object({
  userId: z.string().min(1),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20)
});

const feedbackSchema = z.object({
  userId: z.string().optional(),
  type: z.enum(["wrong_product", "wrong_price", "unclear_image"]).default("wrong_product"),
  selectedProductId: z.string().optional(),
  comment: z.string().max(500).optional()
});

export async function createRecognition(req: Request, res: Response) {
  if (!req.file) {
    res.status(400).json({ error: { code: "IMAGE_REQUIRED", message: "请上传商品图片" } });
    return;
  }

  const userId = typeof req.body.userId === "string" ? req.body.userId : undefined;
  const source = req.body.source === "album" ? "album" : "camera";
  const result = await recognitionService.create({
    file: req.file,
    userId,
    source
  });

  res.status(201).json(result);
}

export async function getRecognition(req: Request, res: Response) {
  const result = await recognitionService.findById(req.params.id);
  if (!result) {
    res.status(404).json({ error: { code: "NOT_FOUND", message: "识别记录不存在" } });
    return;
  }

  res.json(result);
}

export async function getRecognitionHistory(req: Request, res: Response) {
  const query = historyQuerySchema.parse(req.query);
  const result = await recognitionService.history(query);
  res.json(result);
}

export async function submitFeedback(req: Request, res: Response) {
  const payload = feedbackSchema.parse(req.body);
  await recognitionService.feedback(req.params.id, payload);
  res.json({ ok: true });
}
