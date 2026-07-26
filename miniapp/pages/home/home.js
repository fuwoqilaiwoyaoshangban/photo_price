const app = getApp();
const { uploadRecognition, request } = require("../../utils/api");

Page({
  data: {
    uploading: false,
    message: "",
    recentItems: []
  },

  onShow() {
    this.loadRecent();
  },

  async loadRecent() {
    const userId = encodeURIComponent(app.globalData.anonymousUserId);
    try {
      const data = await request(`/recognitions/history?userId=${userId}&page=1&pageSize=3`);
      this.setData({ recentItems: data.items || [] });
    } catch (error) {
      this.setData({ recentItems: [] });
    }
  },

  chooseFromCamera() {
    this.chooseImage("camera");
  },

  chooseFromAlbum() {
    this.chooseImage("album");
  },

  chooseImage(source) {
    wx.chooseMedia({
      count: 1,
      mediaType: ["image"],
      sourceType: [source],
      success: async (res) => {
        const filePath = res.tempFiles[0].tempFilePath;
        await this.submitImage(filePath, source);
      }
    });
  },

  async submitImage(filePath, source) {
    this.setData({ uploading: true, message: "正在识别商品..." });
    try {
      const result = await uploadRecognition(filePath, source, app.globalData.anonymousUserId);
      wx.setStorageSync(`recognition:${result.recognitionId}`, result);
      wx.navigateTo({ url: `/pages/result/result?id=${result.recognitionId}` });
    } catch (error) {
      this.setData({ message: "识别失败，请换一张更清晰的照片重试。" });
    } finally {
      this.setData({ uploading: false });
    }
  },

  openResult(event) {
    const id = event.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/result/result?id=${id}` });
  },

  goHistory() {
    wx.navigateTo({ url: "/pages/history/history" });
  }
});
