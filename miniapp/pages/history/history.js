const app = getApp();
const { request } = require("../../utils/api");

Page({
  data: {
    items: []
  },

  onShow() {
    this.loadHistory();
  },

  async loadHistory() {
    try {
      const userId = encodeURIComponent(app.globalData.anonymousUserId);
      const data = await request(`/recognitions/history?userId=${userId}&page=1&pageSize=20`);
      this.setData({ items: data.items || [] });
    } catch (error) {
      this.setData({ items: [] });
    }
  },

  openResult(event) {
    const id = event.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/result/result?id=${id}` });
  }
});
