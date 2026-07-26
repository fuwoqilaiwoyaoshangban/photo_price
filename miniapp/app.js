App({
  globalData: {
    anonymousUserId: ""
  },

  onLaunch() {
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
