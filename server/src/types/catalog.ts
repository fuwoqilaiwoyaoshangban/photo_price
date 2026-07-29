import type { RecognitionResult } from "./recognition.js";

export type ImageFingerprint = {
  differenceHash: string;
  colorVector: number[];
  centerDifferenceHash: string;
  centerColorVector: number[];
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
  barcode?: string;
  images: CatalogImage[];
  prices: CatalogPrice[];
  createdAt: string;
  updatedAt: string;
};

export type StoredRecognition = {
  storeId: string;
  userId: string;
  source?: "camera" | "album";
  queryFingerprint?: ImageFingerprint;
  result: RecognitionResult;
};

export type CatalogFeedback = {
  feedbackId: string;
  recognitionId: string;
  userId?: string;
  type:
    | "wrong_product"
    | "wrong_price"
    | "unclear_image"
    | "evaluation_correct"
    | "evaluation_wrong"
    | "evaluation_unknown";
  selectedProductId?: string;
  comment?: string;
  createdAt: string;
};

export type StoredEvaluation = {
  record: StoredRecognition;
  feedback: CatalogFeedback[];
};

export type CatalogState = {
  version: 1;
  products: CatalogProduct[];
  recognitions: StoredRecognition[];
  feedback: CatalogFeedback[];
};
