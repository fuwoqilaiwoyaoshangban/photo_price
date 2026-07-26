import type { RecognitionResult } from "./recognition.js";

export type ImageFingerprint = {
  differenceHash: string;
  colorVector: number[];
};

export type CatalogImage = {
  imageId: string;
  imageUrl: string;
  fingerprint: ImageFingerprint;
  source: "camera" | "album";
  createdAt: string;
};

export type CatalogPrice = {
  priceId: string;
  createdByUserId: string;
  value: number;
  currency: "CNY";
  createdAt: string;
};

export type CatalogProduct = {
  productId: string;
  storeId: string;
  createdByUserId: string;
  name: string;
  images: CatalogImage[];
  prices: CatalogPrice[];
  createdAt: string;
  updatedAt: string;
};

export type StoredRecognition = {
  storeId: string;
  userId: string;
  result: RecognitionResult;
};

export type CatalogState = {
  version: 1;
  products: CatalogProduct[];
  recognitions: StoredRecognition[];
};
