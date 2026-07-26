const { request } = require("../../utils/api");

Page({
  data: {
    id: "",
    result: null,
    confidenceText: "",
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
    this.setData({
      result,
      confidenceText: `${confidence}%`
    });
  },

  async reportWrong() {
    try {
      await request(`/recognitions/${this.data.id}/feedback`, {
        method: "POST",
        data: {
          type: "wrong_product",
          comment: "用户在结果页反馈识别不准确"
        }
      });
      wx.showToast({ title: "已收到反馈", icon: "success" });
    } catch (error) {
      wx.showToast({ title: "提交失败", icon: "none" });
    }
  }
});
