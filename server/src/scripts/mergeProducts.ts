import "dotenv/config";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { nanoid } from "nanoid";
import { prisma } from "../services/prismaClient.js";

type MergeOptions = {
  sourceId: string;
  targetId: string;
  name: string;
  price: number;
  execute: boolean;
  backupDir: string;
};

const productInclude = {
  images: { orderBy: { createdAt: "asc" as const } },
  prices: { orderBy: { createdAt: "asc" as const } }
} satisfies Prisma.ProductInclude;

async function main() {
  const options = parseOptions(process.argv.slice(2));
  const [source, target] = await Promise.all([
    prisma.product.findUnique({ where: { id: options.sourceId }, include: productInclude }),
    prisma.product.findUnique({ where: { id: options.targetId }, include: productInclude })
  ]);

  if (!source) {
    throw new Error(`Source product ${options.sourceId} does not exist`);
  }
  if (!target) {
    throw new Error(`Target product ${options.targetId} does not exist`);
  }
  if (source.id === target.id) {
    throw new Error("Source and target products must be different");
  }
  if (source.storeId !== target.storeId) {
    throw new Error("Source and target products must belong to the same store");
  }

  const storeRecognitions = await prisma.recognition.findMany({
    where: { storeId: target.storeId },
    include: { feedback: { orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "asc" }
  });
  const relatedRecognitions = storeRecognitions.filter((recognition) =>
    recognition.topProductId === source.id ||
    recognition.topProductId === target.id ||
    containsProductId(recognition.result, source.id) ||
    containsProductId(recognition.result, target.id) ||
    recognition.feedback.some((feedback) =>
      feedback.selectedProductId === source.id || feedback.selectedProductId === target.id
    )
  );
  const recognitionsToNormalize = storeRecognitions.filter((recognition) =>
    containsProductId(recognition.result, source.id)
  );
  const feedbackToNormalize = storeRecognitions
    .flatMap((recognition) => recognition.feedback)
    .filter((feedback) => feedback.selectedProductId === source.id);
  const storeProductCount = await prisma.product.count({ where: { storeId: target.storeId } });

  const backupPath = await writeBackup(options.backupDir, {
    createdAt: new Date().toISOString(),
    operation: {
      sourceId: source.id,
      targetId: target.id,
      canonicalName: options.name,
      finalPrice: options.price
    },
    products: { source, target },
    relatedRecognitions
  });

  const dryRun = {
    mode: options.execute ? "execute" : "dry-run",
    backupPath,
    storeId: target.storeId,
    source: summarizeProduct(source),
    target: summarizeProduct(target),
    affected: {
      imagesToMove: source.images.length,
      pricesToMove: source.prices.length,
      recognitionsWithTopProductToMove: storeRecognitions.filter(
        (recognition) => recognition.topProductId === source.id
      ).length,
      recognitionResultsToNormalize: recognitionsToNormalize.length,
      feedbackRowsToNormalize: feedbackToNormalize.length
    },
    projected: {
      storeProductCount: storeProductCount - 1,
      targetImageCount: target.images.length + source.images.length,
      targetPriceCount: target.prices.length + source.prices.length + 1,
      finalPrice: options.price
    }
  };

  console.log(JSON.stringify(dryRun, null, 2));
  if (!options.execute) {
    console.log("Dry run only. Re-run with --execute to commit the merge.");
    return;
  }

  const now = new Date();
  const priceId = `price_${nanoid(12)}`;
  await prisma.$transaction(async (transaction) => {
    await transaction.productImage.updateMany({
      where: { productId: source.id },
      data: { productId: target.id }
    });
    await transaction.productPrice.updateMany({
      where: { productId: source.id },
      data: { productId: target.id }
    });
    await transaction.recognition.updateMany({
      where: { topProductId: source.id },
      data: { topProductId: target.id }
    });
    await transaction.feedback.updateMany({
      where: { selectedProductId: source.id },
      data: { selectedProductId: target.id }
    });

    for (const recognition of recognitionsToNormalize) {
      const result = normalizeRecognitionResult(
        recognition.result,
        source.id,
        target.id,
        options.name
      );
      await transaction.recognition.update({
        where: { id: recognition.id },
        data: { result: result as Prisma.InputJsonValue }
      });
    }

    const barcode = target.barcode || source.barcode;
    if (!target.barcode && source.barcode) {
      await transaction.product.update({
        where: { id: source.id },
        data: { barcode: null }
      });
    }
    await transaction.product.update({
      where: { id: target.id },
      data: { name: options.name, barcode, updatedAt: now }
    });
    await transaction.productPrice.create({
      data: {
        id: priceId,
        productId: target.id,
        createdByUserId: target.createdByUserId,
        price: new Prisma.Decimal(options.price),
        currency: "CNY",
        createdAt: now
      }
    });
    await transaction.product.delete({ where: { id: source.id } });

    const [sourceCount, merged] = await Promise.all([
      transaction.product.count({ where: { id: source.id } }),
      transaction.product.findUnique({
        where: { id: target.id },
        include: productInclude
      })
    ]);
    const currentPrice = merged?.prices.at(-1)?.price.toNumber();
    if (
      sourceCount !== 0 ||
      !merged ||
      merged.images.length !== dryRun.projected.targetImageCount ||
      currentPrice !== options.price
    ) {
      throw new Error("Merge verification failed; transaction was rolled back");
    }
  }, { maxWait: 5_000, timeout: 30_000 });

  const merged = await prisma.product.findUnique({
    where: { id: target.id },
    include: productInclude
  });
  console.log(JSON.stringify({
    merged: true,
    sourceId: source.id,
    target: merged ? summarizeProduct(merged) : null,
    currentPrice: merged?.prices.at(-1)?.price.toNumber(),
    backupPath
  }, null, 2));
}

function parseOptions(args: string[]): MergeOptions {
  const values = new Map<string, string>();
  let execute = false;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--execute") {
      execute = true;
      continue;
    }
    if (!argument.startsWith("--") || !args[index + 1]) {
      throw new Error(`Invalid argument: ${argument}`);
    }
    values.set(argument, args[index + 1]);
    index += 1;
  }

  const sourceId = values.get("--source");
  const targetId = values.get("--target");
  const name = values.get("--name");
  const price = Number(values.get("--price"));
  if (!sourceId || !targetId || !name || !Number.isFinite(price) || price <= 0) {
    throw new Error(
      "Usage: npm run products:merge -- --source SOURCE_ID --target TARGET_ID " +
      "--name NAME --price PRICE [--execute] [--backup-dir PATH]"
    );
  }

  return {
    sourceId,
    targetId,
    name,
    price,
    execute,
    backupDir: path.resolve(
      values.get("--backup-dir") || path.join(process.cwd(), "..", "backups", "product-merges")
    )
  };
}

async function writeBackup(backupDir: string, data: unknown) {
  await mkdir(backupDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `product-merge-${timestamp}.json`;
  const backupPath = path.join(backupDir, filename);
  await writeFile(backupPath, JSON.stringify(data, null, 2), "utf8");
  return backupPath;
}

function summarizeProduct(product: {
  id: string;
  name: string;
  barcode: string | null;
  images: unknown[];
  prices: Array<{ price: Prisma.Decimal; createdAt: Date }>;
}) {
  return {
    id: product.id,
    name: product.name,
    barcode: product.barcode,
    imageCount: product.images.length,
    priceCount: product.prices.length,
    currentPrice: product.prices.at(-1)?.price.toNumber() ?? null,
    currentPriceAt: product.prices.at(-1)?.createdAt.toISOString() ?? null
  };
}

function containsProductId(value: unknown, productId: string): boolean {
  if (value === productId) {
    return true;
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsProductId(item, productId));
  }
  if (isRecord(value)) {
    return Object.values(value).some((item) => containsProductId(item, productId));
  }
  return false;
}

function normalizeRecognitionResult(
  value: unknown,
  sourceId: string,
  targetId: string,
  canonicalName: string
): unknown {
  const normalized = replaceProductId(value, sourceId, targetId);
  if (!isRecord(normalized)) {
    return normalized;
  }

  if (isRecord(normalized.topCandidate) && normalized.topCandidate.productId === targetId) {
    normalized.topCandidate.name = canonicalName;
  }
  if (Array.isArray(normalized.candidates)) {
    const candidates: unknown[] = [];
    const candidateIndexes = new Map<string, number>();
    for (const item of normalized.candidates) {
      if (!isRecord(item) || typeof item.productId !== "string") {
        candidates.push(item);
        continue;
      }
      if (item.productId === targetId) {
        item.name = canonicalName;
      }
      const existingIndex = candidateIndexes.get(item.productId);
      if (existingIndex === undefined) {
        candidateIndexes.set(item.productId, candidates.length);
        candidates.push(item);
        continue;
      }
      const existing = candidates[existingIndex];
      const existingConfidence = isRecord(existing) ? Number(existing.confidence) : -1;
      if (Number(item.confidence) > existingConfidence) {
        candidates[existingIndex] = item;
      }
    }
    normalized.candidates = candidates;
  }
  return normalized;
}

function replaceProductId(value: unknown, sourceId: string, targetId: string): unknown {
  if (value === sourceId) {
    return targetId;
  }
  if (Array.isArray(value)) {
    return value.map((item) => replaceProductId(item, sourceId, targetId));
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, replaceProductId(item, sourceId, targetId)])
    );
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
