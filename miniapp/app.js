App({
  globalData: {
    anonymousUserId: "",
    storeId: "",
    recognitionImages: {},
    recognitionSources: {},
    pendingProductImage: null
  },

  onLaunch() {
    this.globalData.storeId = wx.getStorageSync("storeId") || "";
    const storedId = wx.getStorageSync("anonymousUserId");
    if (storedId) {
      this.globalData.anonymousUserId = storedId;
      return;
    }

    const id = `anon_${Date.now()}_${Math.random().toString(16).slice(2)}`;
    wx.setStorageSync("anonymousUserId", id);
    this.globalData.anonymousUserId = id;
  }
});
