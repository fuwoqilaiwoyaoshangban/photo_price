export type ProductCandidate = {
  productId: string;
  name: string;
  brand: string;
  category: string;
  spec: string;
  confidence: number;
};

export type PriceResult = {
  min: number;
  max: number;
  median: number;
  currency: "CNY";
  confidence: number;
  updatedAt: string;
};

export type PriceSource = {
  name: string;
  price: number;
  url: string | null;
  updatedAt: string;
};

export type RecognitionResult = {
  recognitionId: string;
  status: "pending" | "processing" | "completed" | "failed";
  imageUrl: string;
  matchedImageUrl: string;
  topCandidate: ProductCandidate;
  price: PriceResult;
  priceHistory: Array<{
    price: number;
    currency: "CNY";
    createdByUserId: string;
    createdAt: string;
  }>;
  sources: PriceSource[];
  candidates: ProductCandidate[];
  createdAt: string;
};

export type RecognitionFeedback = {
  userId?: string;
  type: "wrong_product" | "wrong_price" | "unclear_image";
  selectedProductId?: string;
  comment?: string;
};
