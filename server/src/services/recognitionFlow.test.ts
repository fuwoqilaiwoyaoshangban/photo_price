import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import sharp from "sharp";

test("confirms a background-changed candidate and reuses it as a new sample", async () => {
  const testRoot = await mkdtemp(path.join(tmpdir(), "photo-price-flow-"));
  process.env.CATALOG_DATA_FILE = path.join(testRoot, "catalog.json");
  process.env.UPLOADS_DIR = path.join(testRoot, "uploads");
  process.env.PUBLIC_BASE_URL = "http://test.local";
  process.env.AUTO_MATCH_THRESHOLD = "0.95";
  process.env.CANDIDATE_MATCH_THRESHOLD = "0.76";

  try {
    const [{ productService }, { recognitionService }] = await Promise.all([
      import("./productService.js"),
      import("./recognitionService.js")
    ]);
    const [catalogPhoto, changedBackgroundPhoto, unrelatedPhoto] = await Promise.all([
      createBottlePhoto("#eef2f6"),
      createBottlePhoto("#2f604c"),
      createBoxPhoto()
    ]);
    const product = await productService.create({
      file: toUpload(catalogPhoto, "catalog.jpg"),
      storeId: "STORE_FLOW_TEST",
      userId: "clerk_1",
      name: "背景变化测试商品",
      price: 19.9,
      source: "camera"
    });
    assert.equal(product.sampleCount, 1);

    const unknownEvaluation = await recognitionService.create({
      file: toUpload(unrelatedPhoto, "evaluation-unknown.jpg"),
      storeId: "STORE_FLOW_TEST",
      userId: "clerk_evaluator",
      source: "camera",
      evaluationMode: true,
      cropApplied: false
    });
    assert.equal(unknownEvaluation.status, "needs_confirmation");
    assert.equal(unknownEvaluation.evaluationMode, true);
    assert.equal(unknownEvaluation.evaluationOutcome, "not_found");
    assert.equal(unknownEvaluation.candidates.length, 1);
    await recognitionService.feedback(unknownEvaluation.recognitionId, "STORE_FLOW_TEST", {
      userId: "clerk_evaluator",
      type: "evaluation_unknown"
    });

    const knownEvaluation = await recognitionService.create({
      file: toUpload(changedBackgroundPhoto, "evaluation-known.jpg"),
      storeId: "STORE_FLOW_TEST",
      userId: "clerk_evaluator",
      source: "camera",
      evaluationMode: true,
      cropApplied: true
    });
    assert.equal(knownEvaluation.evaluationOutcome, "needs_confirmation");
    assert.equal(knownEvaluation.cropApplied, true);
    assert.equal(knownEvaluation.topCandidate.productId, product.productId);
    await assert.rejects(
      () => recognitionService.confirm({
        recognitionId: knownEvaluation.recognitionId,
        storeId: "STORE_FLOW_TEST",
        userId: "clerk_evaluator",
        productId: product.productId
      }),
      (error: unknown) => (error as { code?: string }).code === "EVALUATION_CONFIRM_FORBIDDEN"
    );
    await recognitionService.feedback(knownEvaluation.recognitionId, "STORE_FLOW_TEST", {
      userId: "clerk_evaluator",
      type: "evaluation_correct",
      selectedProductId: product.productId
    });

    const evaluations = await recognitionService.evaluations({
      storeId: "STORE_FLOW_TEST",
      page: 1,
      pageSize: 20
    });
    assert.equal(evaluations.total, 2);
    assert.equal(evaluations.summary.labeled, 2);
    assert.equal(evaluations.summary.top1Accuracy, 1);
    assert.equal(evaluations.summary.candidateRecall, 1);
    assert.equal(evaluations.summary.unknownRejectionRate, 1);
    assert.equal(evaluations.summary.decisionAccuracy, 1);

    await assert.rejects(
      () => recognitionService.create({
        file: toUpload(unrelatedPhoto, "unrelated.jpg"),
        storeId: "STORE_FLOW_TEST",
        userId: "clerk_2",
        source: "camera"
      }),
      (error: unknown) => (error as { code?: string }).code === "PRODUCT_NOT_FOUND"
    );

    const review = await recognitionService.create({
      file: toUpload(changedBackgroundPhoto, "query.jpg"),
      storeId: "STORE_FLOW_TEST",
      userId: "clerk_2",
      source: "camera"
    });

    assert.equal(review.status, "needs_confirmation");
    assert.equal(review.candidates[0].productId, product.productId);

    const confirmed = await recognitionService.confirm({
      recognitionId: review.recognitionId,
      storeId: "STORE_FLOW_TEST",
      userId: "clerk_2",
      productId: product.productId
    });
    assert.equal(confirmed.status, "completed");
    assert.equal(confirmed.price.median, 19.9);

    const repeated = await recognitionService.create({
      file: toUpload(changedBackgroundPhoto, "query-again.jpg"),
      storeId: "STORE_FLOW_TEST",
      userId: "clerk_3",
      source: "camera"
    });
    assert.equal(repeated.status, "completed");
    assert.equal(repeated.topCandidate.productId, product.productId);
    assert.ok(repeated.topCandidate.confidence > 0.98);
    assert.equal(repeated.matchedImageUrl, review.imageUrl);

    const rotatedSample = await sharp(catalogPhoto)
      .rotate(10, { background: "#eef2f6" })
      .jpeg()
      .toBuffer();
    const addedSample = await productService.addImage({
      file: toUpload(rotatedSample, "rotated-sample.jpg"),
      productId: product.productId,
      storeId: "STORE_FLOW_TEST",
      userId: "clerk_1",
      source: "camera"
    });
    assert.equal(addedSample.imageAdded, true);
    assert.equal(addedSample.sampleCount, 3);

    const duplicateSample = await productService.addImage({
      file: toUpload(rotatedSample, "rotated-duplicate.jpg"),
      productId: product.productId,
      storeId: "STORE_FLOW_TEST",
      userId: "clerk_1",
      source: "camera"
    });
    assert.equal(duplicateSample.imageAdded, false);
    assert.equal(duplicateSample.sampleCount, 3);

    const history = await recognitionService.history({
      storeId: "STORE_FLOW_TEST",
      page: 1,
      pageSize: 20
    });
    assert.equal(history.total, 2);

    await assert.rejects(
      () => productService.addImage({
        file: toUpload(rotatedSample, "wrong-store.jpg"),
        productId: product.productId,
        storeId: "STORE_OTHER",
        userId: "clerk_4",
        source: "camera"
      }),
      (error: unknown) => (error as { code?: string }).code === "PRODUCT_NOT_FOUND"
    );

    await assert.rejects(
      () => recognitionService.create({
        file: toUpload(changedBackgroundPhoto, "other-store.jpg"),
        storeId: "STORE_OTHER",
        userId: "clerk_4",
        source: "camera"
      }),
      (error: unknown) => (error as { code?: string }).code === "PRODUCT_NOT_FOUND"
    );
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

async function createBottlePhoto(background: string) {
  const subject = `<svg width="600" height="800" xmlns="http://www.w3.org/2000/svg">
    <rect x="215" y="85" width="170" height="90" rx="20" fill="#1967b3"/>
    <rect x="150" y="150" width="300" height="570" rx="70" fill="#f8fafc" stroke="#17202a" stroke-width="14"/>
    <rect x="165" y="340" width="270" height="190" fill="#e83535"/>
    <circle cx="300" cy="435" r="58" fill="#ffffff"/>
  </svg>`;

  return sharp({
    create: { width: 600, height: 800, channels: 3, background }
  })
    .composite([{ input: Buffer.from(subject), top: 0, left: 0 }])
    .jpeg()
    .toBuffer();
}

async function createBoxPhoto() {
  const subject = `<svg width="600" height="800" xmlns="http://www.w3.org/2000/svg">
    <rect x="115" y="155" width="370" height="500" fill="#f9d648" stroke="#17202a" stroke-width="14"/>
    <path d="M145 215 L455 595 M455 215 L145 595" stroke="#24724a" stroke-width="42"/>
  </svg>`;

  return sharp({
    create: { width: 600, height: 800, channels: 3, background: "#eef2f6" }
  })
    .composite([{ input: Buffer.from(subject), top: 0, left: 0 }])
    .jpeg()
    .toBuffer();
}
