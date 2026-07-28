const app = getApp();
const { uploadProduct, uploadRecognition, request } = require("../../utils/api");
const { previewImage, resolveImagePath } = require("../../utils/image");

Page({
  data: {
    mode: "lookup",
    storeId: "",
    storeDraft: "",
    showStoreSetup: false,
    selectedImage: "",
    selectedSource: "camera",
    productName: "",
    productPrice: "",
    querying: false,
    saving: false,
    message: "",
    recentItems: []
  },

  onShow() {
    const storeId = app.globalData.storeId || "";
    const requestedMode = wx.getStorageSync("requestedHomeMode");
    if (requestedMode) {
      wx.removeStorageSync("requestedHomeMode");
    }

    this.setData({
      storeId,
      storeDraft: storeId,
      showStoreSetup: !storeId,
      mode: requestedMode || this.data.mode
    });

    if (storeId) {
      this.loadRecent();
    }
  },

  switchMode(event) {
    this.setData({ mode: event.currentTarget.dataset.mode, message: "" });
  },

  openStoreSetup() {
    this.setData({ showStoreSetup: true, storeDraft: this.data.storeId });
  },

  onStoreInput(event) {
    this.setData({ storeDraft: event.detail.value });
  },

  saveStore() {
    const storeId = this.data.storeDraft.trim().toUpperCase();
    if (!storeId) {
      wx.showToast({ title: "请输入店铺码", icon: "none" });
      return;
    }

    wx.setStorageSync("storeId", storeId);
    app.globalData.storeId = storeId;
    this.setData({ storeId, storeDraft: storeId, showStoreSetup: false, recentItems: [] });
    this.loadRecent();
  },

  async loadRecent() {
    const storeId = encodeURIComponent(this.data.storeId);
    if (!storeId) {
      return;
    }

    try {
      const data = await request(`/products?storeId=${storeId}&page=1&pageSize=3`);
      const recentItems = (data.items || []).map((item) => ({
        ...item,
        displayImageUrl: item.imageUrl || "",
        imageFailed: !item.imageUrl
      }));
      this.setData({ recentItems });
      recentItems.forEach((item, index) => {
        this.resolveRecentImage(item, index);
      });
    } catch (error) {
      this.setData({ recentItems: [] });
    }
  },

  async resolveRecentImage(item, index) {
    if (!item.imageUrl) {
      return;
    }
    try {
      const displayImageUrl = await resolveImagePath(item.imageUrl);
      const currentItem = this.data.recentItems[index];
      if (!currentItem || currentItem.productId !== item.productId) {
        return;
      }
      this.setData({
        [`recentItems[${index}].displayImageUrl`]: displayImageUrl,
        [`recentItems[${index}].imageFailed`]: false
      });
    } catch (error) {
      const currentItem = this.data.recentItems[index];
      if (currentItem && currentItem.productId === item.productId) {
        this.setData({ [`recentItems[${index}].imageFailed`]: true });
      }
    }
  },

  previewSelectedImage() {
    previewImage(this.data.selectedImage, [this.data.selectedImage]);
  },

  previewRecentImage(event) {
    const index = Number(event.currentTarget.dataset.index);
    const item = this.data.recentItems[index];
    if (item) {
      const imageUrl = item.displayImageUrl || item.imageUrl;
      previewImage(imageUrl, [imageUrl]);
    }
  },

  handleRecentImageLoad(event) {
    const index = Number(event.currentTarget.dataset.index);
    this.setData({ [`recentItems[${index}].imageFailed`]: false });
  },

  handleRecentImageError(event) {
    const index = Number(event.currentTarget.dataset.index);
    this.setData({ [`recentItems[${index}].imageFailed`]: true });
  },

  lookupFromCamera() {
    this.chooseImage("camera", "lookup");
  },

  lookupFromAlbum() {
    this.chooseImage("album", "lookup");
  },

  recordFromCamera() {
    this.chooseImage("camera", "record");
  },

  recordFromAlbum() {
    this.chooseImage("album", "record");
  },

  chooseImage(source, action) {
    if (!this.ensureStore()) {
      return;
    }

    wx.chooseMedia({
      count: 1,
      mediaType: ["image"],
      sourceType: [source],
      success: async (res) => {
        const filePath = res.tempFiles[0].tempFilePath;
        if (action === "lookup") {
          await this.submitLookup(filePath, source);
          return;
        }
        this.setData({ selectedImage: filePath, selectedSource: source, message: "" });
      }
    });
  },

  async submitLookup(filePath, source) {
    this.setData({ querying: true, message: "正在查询店铺价格..." });
    try {
      const result = await uploadRecognition(
        filePath,
        source,
        app.globalData.anonymousUserId,
        this.data.storeId
      );
      wx.setStorageSync(`recognition:${result.recognitionId}`, result);
      app.globalData.recognitionImages[result.recognitionId] = filePath;
      wx.navigateTo({ url: `/pages/result/result?id=${result.recognitionId}` });
    } catch (error) {
      if (errorCode(error) === "PRODUCT_NOT_FOUND") {
        this.setData({
          mode: "record",
          selectedImage: filePath,
          selectedSource: source,
          message: "该商品还没有定价，请补充价格后保存。"
        });
        return;
      }
      this.setData({ message: errorMessage(error, "查询失败，请换一张清晰照片重试。") });
    } finally {
      this.setData({ querying: false });
    }
  },

  onNameInput(event) {
    this.setData({ productName: event.detail.value });
  },

  onPriceInput(event) {
    this.setData({ productPrice: event.detail.value });
  },

  async saveProduct() {
    if (!this.ensureStore()) {
      return;
    }
    if (!this.data.selectedImage) {
      wx.showToast({ title: "请先拍摄商品", icon: "none" });
      return;
    }

    const price = Number(this.data.productPrice);
    if (!Number.isFinite(price) || price <= 0) {
      wx.showToast({ title: "请输入有效价格", icon: "none" });
      return;
    }

    this.setData({ saving: true, message: "正在保存店铺价格..." });
    try {
      const result = await uploadProduct(this.data.selectedImage, {
        source: this.data.selectedSource,
        userId: app.globalData.anonymousUserId,
        storeId: this.data.storeId,
        name: this.data.productName.trim(),
        price
      });
      wx.showToast({ title: result.matchedExisting ? "价格已更新" : "商品已录入", icon: "success" });
      this.setData({
        mode: "lookup",
        selectedImage: "",
        productName: "",
        productPrice: "",
        message: ""
      });
      this.loadRecent();
    } catch (error) {
      this.setData({ message: errorMessage(error, "保存失败，请稍后重试。") });
    } finally {
      this.setData({ saving: false });
    }
  },

  ensureStore() {
    if (this.data.storeId) {
      return true;
    }
    this.setData({ showStoreSetup: true });
    wx.showToast({ title: "请先设置店铺码", icon: "none" });
    return false;
  },

  goHistory() {
    if (this.ensureStore()) {
      wx.navigateTo({ url: "/pages/history/history" });
    }
  }
});

function errorCode(error) {
  return error && error.error ? error.error.code : "";
}

function errorMessage(error, fallback) {
  return error && error.error && error.error.message ? error.error.message : fallback;
}
