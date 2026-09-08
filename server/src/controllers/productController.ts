import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { authContext } from "../middleware/auth.js";
import { productService } from "../services/productService.js";
import { AppError } from "../utils/appError.js";

const createProductSchema = z.object({
  name: z.string().trim().max(100, "商品名称不能超过 100 个字符").optional(),
  barcode: z.string().trim().max(64, "条码格式不正确").optional(),
  price: z.coerce
    .number({ invalid_type_error: "价格不能为空" })
    .finite("价格格式不正确")
    .positive("价格必须大于 0")
    .max(99999999, "价格超出允许范围"),
  source: z.enum(["camera", "album"]).default("camera")
});

const listProductSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20)
});

const searchProductSchema = z.object({
  q: z.string().trim().max(100, "搜索关键字过长").default(""),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(50).default(20)
});

const barcodeQuerySchema = z.object({
  code: z.string().trim().min(1, "缺少条码参数")
});

const addProductImageSchema = z.object({
  source: z.enum(["camera", "album"]).default("camera")
});

export async function createProduct(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = createProductSchema.parse(req.body);
    const context = authContext(req);
    const result = await productService.create({
      file: req.file,
      storeId: context.storeId,
      userId: context.userId,
      name: payload.name || undefined,
      barcode: payload.barcode || undefined,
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
    const result = await productService.list({ ...query, storeId: authContext(req).storeId });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function searchProducts(req: Request, res: Response, next: NextFunction) {
  try {
    const query = searchProductSchema.parse(req.query);
    const result = await productService.search({
      storeId: authContext(req).storeId,
      keyword: query.q,
      page: query.page,
      pageSize: query.pageSize
    });
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function lookupProductByBarcode(req: Request, res: Response, next: NextFunction) {
  try {
    const query = barcodeQuerySchema.parse(req.query);
    const result = await productService.lookupByBarcode({
      storeId: authContext(req).storeId,
      barcode: query.code
    });
    if (!result) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "该商品还没有录入价格，可扫码或拍照录入");
    }
    res.json(result);
  } catch (error) {
    next(error);
  }
}

export async function findProductById(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await productService.detail({
      storeId: authContext(req).storeId,
      productId: req.params.id
    });
    if (!result) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "商品不存在或不属于当前店铺");
    }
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
    const context = authContext(req);
    const result = await productService.addImage({
      file: req.file,
      productId: req.params.id,
      storeId: context.storeId,
      userId: context.userId,
      source: payload.source
    });
    res.status(result.imageAdded ? 201 : 200).json(result);
  } catch (error) {
    next(error);
  }
}
