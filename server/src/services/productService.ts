import { nanoid } from "nanoid";
import { imageFingerprintService } from "./imageFingerprintService.js";
import { barcodeService } from "./barcodeService.js";
import { catalogStore } from "./catalogStore.js";
import { storageService } from "./storageService.js";

const matchThreshold = Number(process.env.IMAGE_MATCH_THRESHOLD || 0.76);

export const productService = {
  async create(input: {
    file: Express.Multer.File;
    storeId: string;
    userId: string;
    name?: string;
    price: number;
    source: "camera" | "album";
  }) {
    const fingerprint = await imageFingerprintService.create(input.file.buffer);
    const barcode = await barcodeService.detect(input.file.buffer);
    const storedImage = await storageService.saveImage(input.file, "product");
    const now = new Date().toISOString();
    const registration = await catalogStore.registerProduct({
      storeId: input.storeId,
      userId: input.userId,
      name: input.name,
      price: input.price,
      barcode: barcode || undefined,
      matchThreshold,
      image: {
        imageId: storedImage.id || `image_${nanoid(12)}`,
        imageUrl: storedImage.url,
        fingerprint,
        source: input.source,
        createdAt: now
      }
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
    imageUrl: latestImage.imageUrl,
    price: latestPrice.value,
    currency: latestPrice.currency,
    matchedExisting,
    priceCount: product.prices.length,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt
  };
}
