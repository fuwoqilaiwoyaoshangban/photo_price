const { getProduct } = require("../../utils/api");
const { previewImage, resolveImagePath } = require("../../utils/image");
const app = getApp();

Page({
  data: {
    id: "",
    product: null,
    priceText: "",
    updatedAtText: "",
    priceHistory: [],
    imageUrl: "",
    imageFailed: false,
    message: "正在加载..."
  },

  onLoad(options) {
    const id = (options && options.id) || "";
    this.setData({ id });
    this.init(id);
  },

  async init(id) {
    if (!id) {
      this.setData({ message: "商品标识无效。" });
      return;
    }
    try {
      await app.ensureLogin();
    } catch (error) {
      this.setData({ message: "登录状态失效，请返回首页重新登录。" });
      return;
    }
    this.loadProduct(id);
  },

  async loadProduct(id) {
    try {
      const product = await getProduct(id);
      this.applyProduct(product);
    } catch (error) {
      this.setData({ message: "商品不存在或已被删除。" });
    }
  },

  applyProduct(product) {
    const priceHistory = (product.priceHistory || []).map((item) => ({
      ...item,
      priceText: Number(item.price).toFixed(2),
      createdAtText: formatTime(item.createdAt)
    }));
    const hasImage = Boolean(product.imageUrl);
    this.setData({
      product,
      priceText: Number(product.price).toFixed(2),
      updatedAtText: formatTime(product.updatedAt),
      priceHistory,
      imageUrl: product.imageUrl || "",
      imageFailed: !hasImage
    });
    if (hasImage) {
      this.resolveImage(product.imageUrl);
    }
  },

  async resolveImage(source) {
    try {
      const displayUrl = await resolveImagePath(source);
      this.setData({ imageUrl: displayUrl, imageFailed: false });
    } catch (error) {
      // Keep the original URL available for a later retry.
    }
  },

  handleImageError() {
    this.setData({ imageFailed: true });
  },

  previewProductImage() {
    const url = this.data.imageUrl;
    if (url) {
      previewImage(url, [url]);
    }
  },

  copyBarcode() {
    const barcode = this.data.product && this.data.product.barcode;
    if (!barcode) {
      return;
    }
    wx.setClipboardData({
      data: barcode,
      success: () => wx.showToast({ title: "条码已复制", icon: "success" })
    });
  },

  backToLookup() {
    wx.navigateBack();
  }
});

function formatTime(value) {
  return value ? value.replace("T", " ").slice(0, 16) : "";
}
