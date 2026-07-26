import type { ProductCandidate } from "../types/recognition.js";

export const priceService = {
  async estimate(candidate: ProductCandidate) {
    return {
      price: {
        min: 3.9,
        max: 5.9,
        median: 4.9,
        currency: "CNY",
        confidence: Math.min(candidate.confidence, 0.78),
        updatedAt: new Date().toISOString()
      },
      sources: [
        {
          name: "内部价格库",
          price: 4.9,
          url: null,
          updatedAt: new Date().toISOString()
        },
        {
          name: "附近商超参考",
          price: 5.5,
          url: null,
          updatedAt: new Date().toISOString()
        }
      ]
    };
  }
};
