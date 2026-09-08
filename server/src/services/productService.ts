import { nanoid } from "nanoid";
import { imageFingerprintService } from "./imageFingerprintService.js";
import { barcodeService, normalizeBarcode } from "./barcodeService.js";
import { catalogStore } from "./catalogStore.js";
import { storageService } from "./storageService.js";
import { AppError } from "../utils/appError.js";
import type { CatalogProduct } from "../types/catalog.js";

const matchThreshold = Number(process.env.IMAGE_MATCH_THRESHOLD || 0.76);
const duplicateImageThreshold = 0.98;

export const productService = {
  async create(input: {
    file?: Express.Multer.File;
    storeId: string;
    userId: string;
    name?: string;
    price: number;
    barcode?: string;
    source?: "camera" | "album";
  }) {
    const name = (input.name || "").trim();
    const providedBarcode = normalizeBarcode(input.barcode);
    const fingerprint = input.file
      ? await imageFingerprintService.create(input.file.buffer)
      : null;
    const detectedBarcode = input.file ? await barcodeService.detect(input.file.buffer) : null;
    const barcode = providedBarcode || detectedBarcode || "";

    if (!barcode && !name) {
      if (!input.file) {
        throw new AppError(400, "PRODUCT_NAME_REQUIRED", "请输入商品名称或扫描商品条码");
      }
      const visualTop = fingerprint
        ? (await catalogStore.findMatches(input.storeId, fingerprint, null, 1))[0]
        : undefined;
      const wouldMerge = Boolean(
        visualTop && visualTop.confidence >= matchThreshold && !visualTop.product.barcode
      );
      if (!wouldMerge) {
        throw new AppError(400, "PRODUCT_NAME_REQUIRED", "未识别到商品条码，请填写商品名称以便后续查询");
      }
    }

    const storedImage = input.file && fingerprint
      ? await storageService.saveImage(input.file, "product")
      : null;
    const now = new Date().toISOString();
    const registration = await catalogStore.registerProduct({
      storeId: input.storeId,
      userId: input.userId,
      name: name || undefined,
      price: input.price,
      barcode: barcode || undefined,
      matchThreshold,
      image: storedImage && fingerprint
        ? {
            imageId: storedImage.id || `image_${nanoid(12)}`,
            imageUrl: storedImage.url,
            fingerprint,
            source: input.source || "camera",
            createdAt: now
          }
        : undefined
    });

    return toProductResponse(registration.product, registration.matchedExisting);
  },

  async list(input: { storeId: string; page: number; pageSize: number }) {
    const result = await catalogStore.listProducts(input.storeId, input.page, input.pageSize);
    return {
      items: result.items.map((product) => toProductResponse(product, false)),
      page: input.page,
      pageSize: input.pageSize,
      total: result.total
    };
  },

  async search(input: { storeId: string; keyword: string; page: number; pageSize: number }) {
    const result = await catalogStore.searchProducts(
      input.storeId,
      input.keyword,
      input.page,
      input.pageSize
    );
    return {
      items: result.items.map((product) => toProductResponse(product, false)),
      page: input.page,
      pageSize: input.pageSize,
      total: result.total
    };
  },

  async lookupByBarcode(input: { storeId: string; barcode: string }) {
    const code = normalizeBarcode(input.barcode);
    if (!code) {
      return null;
    }
    const product = await catalogStore.findByBarcode(input.storeId, code);
    return product ? toProductDetail(product) : null;
  },

  async detail(input: { storeId: string; productId: string }) {
    const product = await catalogStore.findProduct(input.storeId, input.productId);
    return product ? toProductDetail(product) : null;
  },

  async addImage(input: {
    file: Express.Multer.File;
    productId: string;
    storeId: string;
    userId: string;
    source: "camera" | "album";
  }) {
    const product = await catalogStore.findProduct(input.storeId, input.productId);
    if (!product) {
      throw new AppError(404, "PRODUCT_NOT_FOUND", "商品不存在或不属于当前店铺");
    }

    const [fingerprint, barcode] = await Promise.all([
      imageFingerprintService.create(input.file.buffer),
      barcodeService.detect(input.file.buffer)
    ]);
    if (product.barcode && barcode && product.barcode !== barcode) {
      throw new AppError(409, "BARCODE_CONFLICT", "照片条码与当前商品不一致，请确认照片属于同一商品");
    }

    const duplicate = product.images.find(
      (image) => imageFingerprintService.similarity(fingerprint, image.fingerprint) >= duplicateImageThreshold
    );
    if (duplicate) {
      return {
        productId: product.productId,
        imageAdded: false,
        imageUrl: duplicate.imageUrl,
        sampleCount: product.images.length
      };
    }

    const storedImage = await storageService.saveImage(input.file, "product");
    const previousSampleCount = product.images.length;
    const image = {
      imageId: storedImage.id || `image_${nanoid(12)}`,
      imageUrl: storedImage.url,
      fingerprint,
      source: input.source,
      createdAt: new Date().toISOString()
    };
    await catalogStore.addProductImage(input.storeId, input.productId, image);

    return {
      productId: product.productId,
      imageAdded: true,
      imageUrl: image.imageUrl,
      sampleCount: Math.min(previousSampleCount + 1, 12)
    };
  }
};

function toProductResponse(
  product: Awaited<ReturnType<typeof catalogStore.listProducts>>["items"][number],
  matchedExisting: boolean
) {
  const latestImage = product.images[product.images.length - 1];
  const latestPrice = product.prices[product.prices.length - 1];

  return {
    productId: product.productId,
    productName: product.name,
    barcode: product.barcode || null,
    imageUrl: latestImage ? latestImage.imageUrl : "",
    price: latestPrice.value,
    currency: latestPrice.currency,
    matchedExisting,
    priceCount: product.prices.length,
    sampleCount: product.images.length,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt
  };
}

function toProductDetail(product: CatalogProduct) {
  const latestImage = product.images[product.images.length - 1];
  const latestPrice = product.prices[product.prices.length - 1];

  return {
    productId: product.productId,
    productName: product.name,
    barcode: product.barcode || null,
    imageUrl: latestImage ? latestImage.imageUrl : "",
    price: latestPrice.value,
    currency: latestPrice.currency,
    priceCount: product.prices.length,
    sampleCount: product.images.length,
    priceHistory: product.prices
      .slice(-10)
      .reverse()
      .map((item) => ({
        price: item.value,
        currency: item.currency,
        createdByUserId: item.createdByUserId,
        createdAt: item.createdAt
      })),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt
  };
}
