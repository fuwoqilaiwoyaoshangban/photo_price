const app = getApp();
const { request } = require("../../utils/api");
const { previewImage, resolveImagePath } = require("../../utils/image");

Page({
  data: {
    items: []
  },

  async onShow() {
    try {
      await app.ensureLogin();
      if (!app.globalData.storeId) {
        this.setData({ items: [] });
        return;
      }
      this.loadHistory();
    } catch (error) {
      this.setData({ items: [] });
    }
  },

  async loadHistory() {
    try {
      if (!app.globalData.storeId) {
        this.setData({ items: [] });
        return;
      }
      const data = await request("/recognitions/history?page=1&pageSize=20");
      const items = (data.items || []).map((item) => ({
        ...item,
        displayImageUrl: item.thumbnailUrl || "",
        imageFailed: !item.thumbnailUrl
      }));
      this.setData({ items });
      items.forEach((item, index) => {
        this.resolveHistoryImage(item, index);
      });
    } catch (error) {
      this.setData({ items: [] });
    }
  },

  async resolveHistoryImage(item, index) {
    if (!item.thumbnailUrl) {
      return;
    }
    try {
      const displayImageUrl = await resolveImagePath(item.thumbnailUrl);
      const currentItem = this.data.items[index];
      if (!currentItem || currentItem.recognitionId !== item.recognitionId) {
        return;
      }
      this.setData({
        [`items[${index}].displayImageUrl`]: displayImageUrl,
        [`items[${index}].imageFailed`]: false
      });
    } catch (error) {
      const currentItem = this.data.items[index];
      if (currentItem && currentItem.recognitionId === item.recognitionId) {
        this.setData({ [`items[${index}].imageFailed`]: true });
      }
    }
  },

  previewHistoryImage(event) {
    const index = Number(event.currentTarget.dataset.index);
    const item = this.data.items[index];
    if (item) {
      const imageUrl = item.displayImageUrl || item.thumbnailUrl;
      previewImage(imageUrl, [imageUrl]);
    }
  },

  handleHistoryImageLoad(event) {
    const index = Number(event.currentTarget.dataset.index);
    this.setData({ [`items[${index}].imageFailed`]: false });
  },

  handleHistoryImageError(event) {
    const index = Number(event.currentTarget.dataset.index);
    this.setData({ [`items[${index}].imageFailed`]: true });
  },

  openResult(event) {
    const id = event.currentTarget.dataset.id;
    wx.navigateTo({ url: `/pages/result/result?id=${id}` });
  }
});
