import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";

test("records and looks up products by barcode and fuzzy name", async () => {
  const testRoot = await mkdtemp(path.join(tmpdir(), "photo-price-barcode-"));
  process.env.CATALOG_DATA_FILE = path.join(testRoot, "catalog.json");
  process.env.UPLOADS_DIR = path.join(testRoot, "uploads");
  process.env.PUBLIC_BASE_URL = "http://test.local";
  process.env.AUTO_MATCH_THRESHOLD = "0.95";
  process.env.CANDIDATE_MATCH_THRESHOLD = "0.76";

  try {
    const { productService } = await import("./productService.js");

    const first = await productService.create({
      storeId: "STORE_BARCODE",
      userId: "clerk_1",
      name: "可乐 330ml",
      barcode: "6901234567892",
      price: 3.5
    });
    assert.equal(first.matchedExisting, false);
    assert.equal(first.barcode, "6901234567892");
    assert.equal(first.sampleCount, 0);
    assert.equal(first.priceCount, 1);
    assert.equal(first.imageUrl, "");

    const updated = await productService.create({
      storeId: "STORE_BARCODE",
      userId: "clerk_2",
      barcode: "6901234567892",
      price: 3.8
    });
    assert.equal(updated.matchedExisting, true);
    assert.equal(updated.productId, first.productId);
    assert.equal(updated.price, 3.8);
    assert.equal(updated.priceCount, 2);

    const lookup = await productService.lookupByBarcode({
      storeId: "STORE_BARCODE",
      barcode: "6901234567892"
    });
    assert.ok(lookup);
    assert.equal(lookup.productId, first.productId);
    assert.equal(lookup.price, 3.8);
    assert.equal(lookup.priceHistory.length, 2);
    assert.equal(lookup.priceHistory[0].price, 3.8);

    const manual = await productService.create({
      storeId: "STORE_BARCODE",
      userId: "clerk_1",
      name: "散装瓜子",
      price: 9.9
    });
    assert.equal(manual.matchedExisting, false);
    assert.equal(manual.sampleCount, 0);

    const searchByName = await productService.search({
      storeId: "STORE_BARCODE",
      keyword: "瓜子",
      page: 1,
      pageSize: 10
    });
    assert.equal(searchByName.total, 1);
    assert.equal(searchByName.items[0].productId, manual.productId);
    assert.equal(searchByName.items[0].price, 9.9);

    const searchByBarcode = await productService.search({
      storeId: "STORE_BARCODE",
      keyword: "6901234567892",
      page: 1,
      pageSize: 10
    });
    assert.equal(searchByBarcode.total, 1);
    assert.equal(searchByBarcode.items[0].productId, first.productId);

    await assert.rejects(
      () => productService.create({
        storeId: "STORE_BARCODE",
        userId: "clerk_1",
        price: 5
      }),
      (error: unknown) => (error as { code?: string }).code === "PRODUCT_NAME_REQUIRED"
    );

    const photoBuffer = await createPackagePhoto();
    await assert.rejects(
      () => productService.create({
        storeId: "STORE_BARCODE",
        userId: "clerk_1",
        file: toUpload(photoBuffer, "package.jpg"),
        price: 6
      }),
      (error: unknown) => (error as { code?: string }).code === "PRODUCT_NAME_REQUIRED"
    );
  } finally {
    await rm(testRoot, { recursive: true, force: true });
  }
});

test("normalizes a 12-digit UPC-A code to its EAN-13 form for lookup", async () => {
  const testRoot = await mkdtemp(path.join(tmpdir(), "photo-price-upca-"));
  process.env.CATALOG_DATA_FILE = path.join(testRoot, "catalog.json");
  process.env.UPLOADS_DIR = path.join(testRoot, "uploads");
  process.env.PUBLIC_BASE_URL = "http://test.local";

  try {
    const { productService } = await import("./productService.js");
    await productService.create({
      storeId: "STORE_UPC",
      userId: "clerk_1",
      name: "进口零食",
      barcode: "0123456789012",
      price: 12.5
    });
    const lookup = await productService.lookupByBarcode({
      storeId: "STORE_UPC",
      barcode: "123456789012"
    });
    assert.ok(lookup);
    assert.equal(lookup.productName, "进口零食");
  } finally {
    await rm(testRoot, { recursive: true, force: true });
  }
});

function toUpload(buffer: Buffer, originalname: string) {
  return {
    fieldname: "image",
    originalname,
    encoding: "7bit",
    mimetype: "image/jpeg",
    size: buffer.length,
    destination: "",
    filename: originalname,
    path: "",
    buffer
  } as Express.Multer.File;
}

async function createPackagePhoto() {
  return sharp({
    create: { width: 400, height: 400, channels: 3, background: "#e0a030" }
  })
    .jpeg()
    .toBuffer();
}
