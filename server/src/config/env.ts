export const env = {
  port: Number(process.env.PORT || 3000),
  publicBaseUrl: process.env.PUBLIC_BASE_URL || "http://localhost:3000",
  storageProvider: process.env.STORAGE_PROVIDER || "local",
  visionProvider: process.env.VISION_PROVIDER || "mock",
  priceProvider: process.env.PRICE_PROVIDER || "mock"
};
