import type {
  CatalogImage,
  CatalogProduct,
  ImageFingerprint,
  StoredEvaluation,
  StoredRecognition
} from "./catalog.js";
import type { RecognitionFeedback, RecognitionResult } from "./recognition.js";

export type CatalogMatch = {
  product: CatalogProduct;
  matchedImage: CatalogImage;
  confidence: number;
  matchType: "barcode" | "visual";
};

export type RegisterProductInput = {
  storeId: string;
  userId: string;
  name?: string;
  price: number;
  barcode?: string;
  image?: CatalogImage;
  matchThreshold: number;
};

export interface CatalogStore {
  registerProduct(input: RegisterProductInput): Promise<{
    product: CatalogProduct;
    matchedExisting: boolean;
  }>;
  findMatches(
    storeId: string,
    fingerprint: ImageFingerprint,
    barcode: string | null,
    limit: number
  ): Promise<CatalogMatch[]>;
  findProduct(storeId: string, productId: string): Promise<CatalogProduct | null>;
  listProducts(storeId: string, page: number, pageSize: number): Promise<{
    items: CatalogProduct[];
    total: number;
  }>;
  saveRecognition(
    storeId: string,
    userId: string,
    result: RecognitionResult,
    queryFingerprint?: ImageFingerprint,
    source?: "camera" | "album"
  ): Promise<void>;
  findRecognition(id: string): Promise<StoredRecognition | null>;
  updateRecognition(id: string, result: RecognitionResult): Promise<void>;
  addProductImage(storeId: string, productId: string, image: CatalogImage): Promise<void>;
  listRecognitions(storeId: string, page: number, pageSize: number): Promise<{
    items: StoredRecognition[];
    total: number;
  }>;
  listEvaluationRecords(storeId: string, page: number, pageSize: number): Promise<{
    items: StoredEvaluation[];
    total: number;
  }>;
  saveFeedback(recognitionId: string, payload: RecognitionFeedback): Promise<void>;
  findByBarcode(storeId: string, barcode: string): Promise<CatalogProduct | null>;
  searchProducts(
    storeId: string,
    keyword: string,
    page: number,
    pageSize: number
  ): Promise<{ items: CatalogProduct[]; total: number }>;
}

