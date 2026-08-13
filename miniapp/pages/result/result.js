const { request } = require("../../utils/api");
const { previewImage, resolveImagePath } = require("../../utils/image");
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
    confirmingProductId: "",
    preparingRecord: false,
    currentImageUrl: "",
    sampleImageUrl: "",
    currentImageFailed: false,
    sampleImageFailed: false,
    matchLabel: "",
    noteText: "",
    message: "正在加载..."
  },

  async onLoad(options) {
    this.setData({ id: options.id });
    try {
      await app.ensureLogin();
    } catch (error) {
      this.setData({ message: "登录状态失效，请返回首页重新登录。" });
      return;
    }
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
    const recognitionImages = app.globalData.recognitionImages || {};
    const localImageUrl = recognitionImages[result.recognitionId];
    const currentImageUrl = localImageUrl || result.imageUrl || "";
    const sampleImageUrl = result.matchedImageUrl || "";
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
      currentImageFailed: !currentImageUrl,
      sampleImageFailed: !sampleImageUrl,
      matchLabel,
      noteText: needsConfirmation ? "确认候选商品后采用此价格" : `上次定价 ${formatTime(result.price.updatedAt)}`
    });
    this.resolveResultImages(result.recognitionId, currentImageUrl, sampleImageUrl);
  },

  resolveResultImages(recognitionId, currentImageUrl, sampleImageUrl) {
    this.imageRequestId = recognitionId;
    this.resolveResultImage("current", currentImageUrl, recognitionId);
    this.resolveResultImage("sample", sampleImageUrl, recognitionId);
  },

  async resolveResultImage(type, source, recognitionId) {
    if (!source) {
      return;
    }
    try {
      const displayUrl = await resolveImagePath(source);
      if (this.imageRequestId !== recognitionId) {
        return;
      }
      if (type === "current") {
        this.setData({ currentImageUrl: displayUrl, currentImageFailed: false });
        return;
      }
      this.setData({ sampleImageUrl: displayUrl, sampleImageFailed: false });
    } catch (error) {
      // The original URL remains available for preview and a later retry.
    }
  },

  previewResultImage(event) {
    const current = event.currentTarget.dataset.url;
    const urls = [this.data.currentImageUrl, this.data.sampleImageUrl].filter(Boolean);
    previewImage(current, urls);
  },

  handleImageLoad(event) {
    const type = event.currentTarget.dataset.type;
    this.setData(type === "current"
      ? { currentImageFailed: false }
      : { sampleImageFailed: false });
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
    this.setData({ confirming: true, confirmingProductId: productId });
    try {
      const result = await request(`/recognitions/${this.data.id}/confirm`, {
        method: "POST",
        data: {
          productId
        }
      });
      wx.setStorageSync(`recognition:${result.recognitionId}`, result);
      this.applyResult(result);
      wx.showToast({ title: "已确认商品", icon: "success" });
    } catch (error) {
      wx.showToast({ title: "确认失败，请重试", icon: "none" });
    } finally {
      this.setData({ confirming: false, confirmingProductId: "" });
    }
  },

  continueLookup() {
    wx.navigateBack();
  },

  updatePrice() {
    return this.prepareProductRecord();
  },

  recordAsNew() {
    return this.prepareProductRecord();
  },

  async prepareProductRecord() {
    if (this.data.preparingRecord) {
      return;
    }
    this.setData({ preparingRecord: true });
    try {
      const recognitionImages = app.globalData.recognitionImages || {};
      let filePath = recognitionImages[this.data.id] || this.data.currentImageUrl;
      if (!filePath) {
        throw new Error("Recognition image is unavailable");
      }
      if (/^https?:\/\//i.test(filePath)) {
        filePath = await resolveImagePath(filePath);
      }
      const recognitionSources = app.globalData.recognitionSources || {};
      app.globalData.pendingProductImage = {
        filePath,
        source: recognitionSources[this.data.id] || "camera"
      };
      wx.setStorageSync("requestedHomeMode", "record");
      wx.navigateBack();
    } catch (error) {
      wx.showToast({ title: "照片读取失败，请重新拍摄", icon: "none" });
    } finally {
      this.setData({ preparingRecord: false });
    }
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
