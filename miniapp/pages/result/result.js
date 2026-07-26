const { request } = require("../../utils/api");

Page({
  data: {
    id: "",
    result: null,
    confidenceText: "",
    priceText: "",
    updatedAtText: "",
    priceHistory: [],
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
      return;
    }

    try {
      const result = await request(`/recognitions/${id}`);
      this.applyResult(result);
    } catch (error) {
      this.setData({ message: "结果不存在或已过期。" });
    }
  },

  applyResult(result) {
    const confidence = Math.round((result.topCandidate.confidence || 0) * 100);
    const priceHistory = (result.priceHistory || []).map((item) => ({
      ...item,
      priceText: Number(item.price).toFixed(2),
      createdAtText: formatTime(item.createdAt)
    }));

    this.setData({
      result,
      confidenceText: `${confidence}%`,
      priceText: Number(result.price.median).toFixed(2),
      updatedAtText: formatTime(result.price.updatedAt),
      priceHistory
    });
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
