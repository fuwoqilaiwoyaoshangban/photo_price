const { request } = require("../../utils/api");
const app = getApp();

Page({
  data: {
    id: "",
    result: null,
    confidenceText: "",
    priceText: "",
    updatedAtText: "",
    priceHistory: [],
    candidates: [],
    needsConfirmation: false,
    confirming: false,
    currentImageUrl: "",
    sampleImageUrl: "",
    currentImageFailed: false,
    sampleImageFailed: false,
    matchLabel: "",
    noteText: "",
    message: "正在加载..."
  },

  onLoad(options) {
    this.setData({ id: options.id });
    this.loadResult(options.id);
  },

  async loadResult(id) {
    const cached = wx.getStorageSync(`recognition:${id}`);
    if (cached) {
      this.applyResult(cached);
    }

    try {
      const result = await request(`/recognitions/${id}`);
      wx.setStorageSync(`recognition:${id}`, result);
      this.applyResult(result);
    } catch (error) {
      if (!cached) {
        this.setData({ message: "结果不存在或已过期。" });
      }
    }
  },

  applyResult(result) {
    const confidence = Math.round((result.topCandidate.confidence || 0) * 100);
    const priceHistory = (result.priceHistory || []).map((item) => ({
      ...item,
      priceText: Number(item.price).toFixed(2),
      createdAtText: formatTime(item.createdAt)
    }));
    const candidates = (result.candidates || []).map((item) => ({
      ...item,
      priceText: Number(item.price || 0).toFixed(2),
      confidenceText: `${Math.round((item.confidence || 0) * 100)}%`
    }));
    const needsConfirmation = result.status === "needs_confirmation";
    const localImageUrl = app.globalData.recognitionImages[result.recognitionId];
    const currentImageUrl = localImageUrl || result.imageUrl || "";
    const sampleImageUrl = result.matchedImageUrl || "";
    const currentImageFailed = !currentImageUrl || (
      currentImageUrl === this.data.currentImageUrl && this.data.currentImageFailed
    );
    const sampleImageFailed = !sampleImageUrl || (
      sampleImageUrl === this.data.sampleImageUrl && this.data.sampleImageFailed
    );
    const matchLabel = result.topCandidate.matchType === "barcode"
      ? "条码精确匹配"
      : result.topCandidate.matchType === "manual_confirmation"
        ? "店员已确认"
        : needsConfirmation ? "视觉候选" : "视觉匹配";

    this.setData({
      result,
      confidenceText: `${confidence}%`,
      priceText: Number(result.price.median).toFixed(2),
      updatedAtText: formatTime(result.price.updatedAt),
      priceHistory,
      candidates,
      needsConfirmation,
      currentImageUrl,
      sampleImageUrl,
      currentImageFailed,
      sampleImageFailed,
      matchLabel,
      noteText: needsConfirmation ? "确认候选商品后采用此价格" : `上次定价 ${formatTime(result.price.updatedAt)}`
    });
  },

  previewImage(event) {
    const current = event.currentTarget.dataset.url;
    if (!current) {
      wx.showToast({ title: "图片暂不可用", icon: "none" });
      return;
    }

    const urls = [this.data.currentImageUrl, this.data.sampleImageUrl].filter(Boolean);
    wx.previewImage({
      current,
      urls,
      fail() {
        wx.showToast({ title: "图片预览失败", icon: "none" });
      }
    });
  },

  handleImageError(event) {
    const type = event.currentTarget.dataset.type;
    if (type === "current") {
      this.setData({ currentImageFailed: true });
      return;
    }
    this.setData({ sampleImageFailed: true });
  },

  async confirmCandidate(event) {
    const productId = event.currentTarget.dataset.productId;
    this.setData({ confirming: true });
    try {
      const result = await request(`/recognitions/${this.data.id}/confirm`, {
        method: "POST",
        data: {
          storeId: app.globalData.storeId,
          userId: app.globalData.anonymousUserId,
          productId
        }
      });
      wx.setStorageSync(`recognition:${result.recognitionId}`, result);
      this.applyResult(result);
      wx.showToast({ title: "已确认商品", icon: "success" });
    } catch (error) {
      wx.showToast({ title: "确认失败，请重试", icon: "none" });
    } finally {
      this.setData({ confirming: false });
    }
  },

  continueLookup() {
    wx.navigateBack();
  },

  updatePrice() {
    wx.setStorageSync("requestedHomeMode", "record");
    wx.navigateBack();
  },

  async reportWrong() {
    try {
      await request(`/recognitions/${this.data.id}/feedback`, {
        method: "POST",
        data: {
          type: "wrong_product",
          comment: "店员在结果页反馈商品匹配不准确"
        }
      });
      wx.showToast({ title: "已收到反馈", icon: "success" });
    } catch (error) {
      wx.showToast({ title: "提交失败", icon: "none" });
    }
  }
});

function formatTime(value) {
  return value ? value.replace("T", " ").slice(0, 16) : "";
}
