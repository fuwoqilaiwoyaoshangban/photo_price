import type { ProductCandidate } from "../types/recognition.js";

export const visionService = {
  async recognize(_file: Express.Multer.File) {
    const topCandidate: ProductCandidate = {
      productId: "prod_mock_001",
      name: "示例商品",
      brand: "示例品牌",
      category: "食品饮料",
      spec: "500ml",
      confidence: 0.86
    };

    return {
      topCandidate,
      candidates: [
        topCandidate,
        {
          productId: "prod_mock_002",
          name: "示例商品 330ml",
          brand: "示例品牌",
          category: "食品饮料",
          spec: "330ml",
          confidence: 0.62
        }
      ]
    };
  }
};
