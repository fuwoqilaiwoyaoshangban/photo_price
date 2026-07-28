import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { productService } from "../services/productService.js";

const createProductSchema = z.object({
  storeId: z.string().trim().min(1, "店铺标识不能为空").max(64, "店铺标识不能超过 64 个字符"),
  userId: z.string().trim().min(1, "用户标识不能为空"),
  name: z.string().trim().max(100, "商品名称不能超过 100 个字符").optional(),
  price: z.coerce
    .number({ invalid_type_error: "价格不能为空" })
    .finite("价格格式不正确")
    .positive("价格必须大于 0")
    .max(99999999, "价格超出允许范围"),
  source: z.enum(["camera", "album"]).default("camera")
});

const listProductSchema = z.object({
  storeId: z.string().trim().min(1, "店铺标识不能为空").max(64, "店铺标识不能超过 64 个字符"),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20)
});

const addProductImageSchema = z.object({
  storeId: z.string().trim().min(1, "店铺标识不能为空").max(64, "店铺标识不能超过 64 个字符"),
  userId: z.string().trim().min(1, "用户标识不能为空"),
  source: z.enum(["camera", "album"]).default("camera")
});

export async function createProduct(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.file) {
      res.status(400).json({ error: { code: "IMAGE_REQUIRED", message: "请上传商品图片" } });
      return;
    }

    const payload = createProductSchema.parse(req.body);
    const result = await productService.create({
      file: req.file,
      storeId: payload.storeId,
      userId: payload.userId,
      name: payload.name || undefined,
      price: payload.price,
      source: payload.source
    });

    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function listProducts(req: Request, res: Response, next: NextFunction) {
  try {
    const query = listProductSchema.parse(req.query);
    const result = await productService.list(query);
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function addProductImage(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.file) {
      res.status(400).json({ error: { code: "IMAGE_REQUIRED", message: "请上传商品图片" } });
      return;
    }

    const payload = addProductImageSchema.parse(req.body);
    const result = await productService.addImage({
      file: req.file,
      productId: req.params.id,
      storeId: payload.storeId,
      userId: payload.userId,
      source: payload.source
    });
    res.status(result.imageAdded ? 201 : 200).json(result);
  } catch (error) {
    next(error);
  }
}
