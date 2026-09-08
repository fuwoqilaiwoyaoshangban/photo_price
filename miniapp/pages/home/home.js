const app = getApp();
const {
  uploadProduct,
  uploadProductImage,
  uploadRecognition,
  recordProduct,
  lookupProductByBarcode,
  searchProducts,
  request
} = require("../../utils/api");
const { previewImage, resolveImagePath } = require("../../utils/image");

Page({
  data: {
    mode: "lookup",
    storeId: "",
    storeName: "",
    inviteCode: "",
    displayName: "",
    setupMode: "join",
    employeeRole: "",
    showStoreSetup: false,
    selectedImages: [],
    productName: "",
    productPrice: "",
    recordBarcode: "",
    searchKeyword: "",
    searching: false,
    searchResults: [],
    querying: false,
    querySource: "",
    saving: false,
    message: "",
    recentItems: []
  },

  async onShow() {
    try {
      await app.ensureLogin();
    } catch (error) {
      this.setData({ message: errorMessage(error, "微信登录失败，请重新打开小程序。") });
      return;
    }
    const employee = app.globalData.employee;
    const store = employee && employee.store;
    const storeId = store ? store.storeId : "";
    const requestedMode = wx.getStorageSync("requestedHomeMode");
    const pendingProductImage = app.globalData.pendingProductImage;
    if (requestedMode) {
      wx.removeStorageSync("requestedHomeMode");
    }
    if (pendingProductImage) {
      app.globalData.pendingProductImage = null;
    }

    this.setData({
      storeId,
      storeName: store ? store.storeName : "",
      employeeRole: employee ? employee.role : "",
      displayName: employee ? employee.displayName || "" : "",
      inviteCode: store ? store.inviteCode || "" : "",
      showStoreSetup: !storeId,
      mode: pendingProductImage ? "record" : requestedMode || this.data.mode,
      selectedImages: pendingProductImage ? [pendingProductImage] : this.data.selectedImages,
      message: pendingProductImage ? "请补充商品名称和价格后保存。" : this.data.message
    });

    if (storeId) {
      this.loadRecent();
    }
  },

  switchMode(event) {
    this.setData({
      mode: event.currentTarget.dataset.mode,
      message: "",
      searchKeyword: "",
      searchResults: []
    });
  },

  scanLookup() {
    if (!this.ensureStore()) {
      return;
    }
    wx.scanCode({
      onlyFromCamera: true,
      scanType: ["barCode"],
      success: (res) => this.lookupScannedCode((res.result || "").trim()),
      fail: (error) => {
        if (!isUserCancel(error)) {
          wx.showToast({ title: "扫码失败，请重试", icon: "none" });
        }
      }
    });
  },

  async lookupScannedCode(code) {
    if (!code) {
      wx.showToast({ title: "未识别到条码，请重试", icon: "none" });
      return;
    }
    this.setData({ querying: true, message: "" });
    wx.showLoading({ title: "正在查询", mask: true });
    try {
      const product = await lookupProductByBarcode(code);
      wx.hideLoading();
      this.setData({ querying: false });
      this.openPricePage(product.productId);
    } catch (error) {
      wx.hideLoading();
      this.setData({ querying: false });
      if (errorCode(error) === "PRODUCT_NOT_FOUND") {
        this.setData({
          mode: "record",
          recordBarcode: code,
          productName: "",
          productPrice: "",
          selectedImages: [],
          message: "该条码还没有定价，请补充价格后保存。"
        });
        wx.showToast({ title: "未找到定价，转入录入", icon: "none", duration: 2500 });
      } else {
        const message = errorMessage(error, "查询失败，请稍后重试。");
        this.setData({ message });
        wx.showToast({ title: message, icon: "none", duration: 3000 });
      }
    }
  },

  openPricePage(productId) {
    if (!productId) {
      return;
    }
    wx.navigateTo({ url: `/pages/price/price?id=${productId}` });
  },

  scanRecord() {
    if (!this.ensureStore()) {
      return;
    }
    wx.scanCode({
      onlyFromCamera: true,
      scanType: ["barCode"],
      success: (res) => this.applyScannedRecordCode((res.result || "").trim()),
      fail: (error) => {
        if (!isUserCancel(error)) {
          wx.showToast({ title: "扫码失败，请重试", icon: "none" });
        }
      }
    });
  },

  async applyScannedRecordCode(code) {
    if (!code) {
      wx.showToast({ title: "未识别到条码，请重试", icon: "none" });
      return;
    }
    this.setData({ recordBarcode: code, message: "" });
    try {
      const product = await lookupProductByBarcode(code);
      this.setData({
        productName: product.productName,
        message: `该商品已有定价 ¥${product.price}，保存后将更新价格`
      });
    } catch (error) {
      if (errorCode(error) === "PRODUCT_NOT_FOUND") {
        this.setData({ productName: "", message: "未找到该条码的定价，填写价格后保存。" });
      } else {
        this.setData({ message: "条码已记录，可填写价格保存。" });
      }
    }
  },

  clearRecordBarcode() {
    if (this.data.saving) {
      return;
    }
    this.setData({ recordBarcode: "", productName: "", message: "" });
  },

  onSearchInput(event) {
    this.setData({ searchKeyword: event.detail.value });
  },

  async searchByName() {
    if (!this.ensureStore()) {
      return;
    }
    const keyword = this.data.searchKeyword.trim();
    if (!keyword) {
      wx.showToast({ title: "请输入商品名称", icon: "none" });
      return;
    }
    this.setData({ searching: true, message: "" });
    try {
      const data = await searchProducts(keyword);
      const searchResults = (data.items || []).map((item) => ({
        ...item,
        displayImageUrl: item.imageUrl || "",
        imageFailed: !item.imageUrl,
        sampleSummary: `${item.sampleCount || 0} 张图 · ${item.priceCount} 次定价`
      }));
      this.setData({ searchResults });
      searchResults.forEach((item, index) => {
        this.resolveSearchResultImage(item, index);
      });
    } catch (error) {
      this.setData({ message: errorMessage(error, "搜索失败，请稍后重试。") });
    } finally {
      this.setData({ searching: false });
    }
  },

  async resolveSearchResultImage(item, index) {
    if (!item.imageUrl) {
      return;
    }
    try {
      const displayImageUrl = await resolveImagePath(item.imageUrl);
      const currentItem = this.data.searchResults[index];
      if (!currentItem || currentItem.productId !== item.productId) {
        return;
      }
      this.setData({
        [`searchResults[${index}].displayImageUrl`]: displayImageUrl,
        [`searchResults[${index}].imageFailed`]: false
      });
    } catch (error) {
      const currentItem = this.data.searchResults[index];
      if (currentItem && currentItem.productId === item.productId) {
        this.setData({ [`searchResults[${index}].imageFailed`]: true });
      }
    }
  },

  handleSearchResultImageLoad(event) {
    const index = Number(event.currentTarget.dataset.index);
    this.setData({ [`searchResults[${index}].imageFailed`]: false });
  },

  handleSearchResultImageError(event) {
    const index = Number(event.currentTarget.dataset.index);
    this.setData({ [`searchResults[${index}].imageFailed`]: true });
  },

  openSearchResult(event) {
    this.openPricePage(event.currentTarget.dataset.id);
  },

  openPriceFromRecent(event) {
    this.openPricePage(event.currentTarget.dataset.id);
  },

  openStoreSetup() {
    this.setData({ showStoreSetup: true });
  },

  copyInviteCode() {
    if (!this.data.inviteCode) {
      return;
    }
    wx.setClipboardData({
      data: this.data.inviteCode,
      success: () => wx.showToast({ title: "邀请码已复制", icon: "success" })
    });
  },

  async rotateInviteCode() {
    try {
      const data = await request("/auth/store/invite-code", { method: "POST" });
      app.updateStoreInviteCode(data.store.inviteCode);
      this.setData({ inviteCode: data.store.inviteCode });
      wx.showToast({ title: "邀请码已更新", icon: "success" });
    } catch (error) {
      wx.showToast({ title: errorMessage(error, "更新邀请码失败"), icon: "none" });
    }
  },

  switchSetupMode(event) {
    this.setData({ setupMode: event.currentTarget.dataset.mode, message: "" });
  },

  onStoreNameInput(event) {
    this.setData({ storeName: event.detail.value });
  },

  onInviteCodeInput(event) {
    this.setData({ inviteCode: event.detail.value });
  },

  onDisplayNameInput(event) {
    this.setData({ displayName: event.detail.value });
  },

  async saveStore() {
    if (this.data.setupMode === "create") {
      await this.createStore();
      return;
    }
    await this.bindStore();
  },

  async bindStore() {
    const inviteCode = this.data.inviteCode.trim().toUpperCase();
    if (!inviteCode) {
      wx.showToast({ title: "请输入店铺邀请码", icon: "none" });
      return;
    }
    try {
      const data = await request("/auth/store/bind", {
        method: "POST",
        data: { inviteCode, displayName: this.data.displayName.trim() || undefined }
      });
      app.updateEmployee(data.employee);
      this.setData({ showStoreSetup: false, inviteCode: "", recentItems: [] });
      this.onShow();
    } catch (error) {
      wx.showToast({ title: errorMessage(error, "加入店铺失败，请检查邀请码。"), icon: "none" });
    }
  },

  async createStore() {
    const storeName = this.data.storeName.trim();
    if (!storeName) {
      wx.showToast({ title: "请输入店铺名称", icon: "none" });
      return;
    }
    try {
      const data = await request("/auth/store", {
        method: "POST",
        data: { storeName }
      });
      app.updateEmployee(data.employee);
      this.setData({ showStoreSetup: false, recentItems: [] });
      this.onShow();
    } catch (error) {
      wx.showToast({ title: errorMessage(error, "创建店铺失败，请稍后重试。"), icon: "none" });
    }
  },

  async loadRecent() {
    if (!this.data.storeId) {
      return;
    }

    try {
      const data = await request("/products?page=1&pageSize=3");
      const recentItems = (data.items || []).map((item) => ({
        ...item,
        displayImageUrl: item.imageUrl || "",
        imageFailed: !item.imageUrl,
        sampleSummary: `${item.sampleCount || 1} 张样本 · ${item.priceCount} 次定价`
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

  previewSelectedImage(event) {
    const index = Number(event.currentTarget.dataset.index);
    const images = this.data.selectedImages.map((item) => item.filePath);
    previewImage(images[index], images);
  },

  removeSelectedImage(event) {
    if (this.data.saving) {
      return;
    }
    const index = Number(event.currentTarget.dataset.index);
    const selectedImages = this.data.selectedImages.filter((_item, itemIndex) => itemIndex !== index);
    this.setData({ selectedImages, message: "" });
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

    const remaining = action === "record" ? 6 - this.data.selectedImages.length : 1;
    if (remaining <= 0) {
      wx.showToast({ title: "最多添加 6 张照片", icon: "none" });
      return;
    }

    this.setData({ message: source === "album" ? "正在打开相册..." : "正在打开相机..." });
    wx.chooseMedia({
      count: remaining,
      mediaType: ["image"],
      sourceType: [source],
      sizeType: ["compressed"],
      success: (res) => {
        const selectedFiles = (res.tempFiles || [])
          .map((file) => file.tempFilePath || file.path || "")
          .filter(Boolean);
        if (!selectedFiles.length) {
          this.handleImageSelectionFailure();
          return;
        }
        if (action === "lookup") {
          this.submitLookup(selectedFiles[0], source);
          return;
        }
        const additions = selectedFiles.map((filePath) => ({
          filePath,
          source
        }));
        this.setData({
          selectedImages: this.data.selectedImages.concat(additions).slice(0, 6),
          message: ""
        });
      },
      fail: (error) => {
        if (isUserCancel(error)) {
          this.setData({ message: "" });
          return;
        }
        this.handleImageSelectionFailure();
      }
    });
  },

  handleImageSelectionFailure() {
    const message = "无法读取所选照片，请重新选择或检查相册权限。";
    this.setData({ message });
    wx.showToast({ title: message, icon: "none", duration: 3000 });
  },

  async submitLookup(filePath, source) {
    this.setData({ querying: true, querySource: source, message: "照片已选择，正在识别商品..." });
    wx.showLoading({ title: "正在识别", mask: true });
    let toastMessage = "";
    try {
      const result = await uploadRecognition(
        filePath,
        source,
        { }
      );
      wx.setStorageSync(`recognition:${result.recognitionId}`, result);
      app.globalData.recognitionImages[result.recognitionId] = filePath;
      app.globalData.recognitionSources[result.recognitionId] = source;
      wx.navigateTo({ url: `/pages/result/result?id=${result.recognitionId}` });
    } catch (error) {
      if (errorCode(error) === "PRODUCT_NOT_FOUND") {
        this.setData({
          mode: "record",
          recordBarcode: "",
          productName: "",
          productPrice: "",
          selectedImages: [{ filePath, source }],
          message: "该商品还没有定价，请补充名称和价格后保存。"
        });
        toastMessage = "未找到历史定价";
      } else {
        const message = errorMessage(error, "查询失败，请换一张清晰照片重试。");
        this.setData({ message });
        toastMessage = message;
      }
    } finally {
      wx.hideLoading();
      this.setData({ querying: false, querySource: "" });
    }
    if (toastMessage) {
      wx.showToast({ title: toastMessage, icon: "none", duration: 3500 });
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
    const name = this.data.productName.trim();
    const barcode = this.data.recordBarcode.trim();
    const price = Number(this.data.productPrice);
    if (!Number.isFinite(price) || price <= 0) {
      wx.showToast({ title: "请输入有效价格", icon: "none" });
      return;
    }
    if (!barcode && !name) {
      wx.showToast({ title: "无条码商品请填写商品名称", icon: "none" });
      return;
    }

    this.setData({ saving: true, message: "正在保存店铺价格..." });
    try {
      const images = this.data.selectedImages;
      let result;
      let showModal = false;
      if (!images.length) {
        result = await recordProduct({
          barcode: barcode || undefined,
          name: name || undefined,
          price
        });
      } else {
        const primaryImage = images[0];
        result = await uploadProduct(primaryImage.filePath, {
          source: primaryImage.source,
          name: name || undefined,
          barcode: barcode || undefined,
          price
        });
        let failedCount = 0;
        for (let index = 1; index < images.length; index += 1) {
          this.setData({ message: `正在上传商品样本 ${index + 1}/${images.length}...` });
          try {
            await uploadSampleWithRetry(images[index], result.productId, {
              source: images[index].source
            });
          } catch (error) {
            failedCount += 1;
          }
        }
        if (failedCount) {
          showModal = true;
          wx.showModal({
            title: "商品已保存",
            content: `价格已保存，${images.length - failedCount}/${images.length} 张样本上传成功。`,
            showCancel: false
          });
        }
      }
      if (!showModal) {
        wx.showToast({
          title: result.matchedExisting ? "价格已更新" : "商品已录入",
          icon: "success"
        });
      }
      this.setData({
        mode: "lookup",
        selectedImages: [],
        productName: "",
        productPrice: "",
        recordBarcode: "",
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
    wx.showToast({ title: "请先加入或创建店铺", icon: "none" });
    return false;
  },

  goHistory() {
    if (this.ensureStore()) {
      wx.navigateTo({ url: "/pages/history/history" });
    }
  },

  goEvaluation() {
    if (this.ensureStore()) {
      wx.navigateTo({ url: "/pages/evaluation/evaluation" });
    }
  }
});

function errorCode(error) {
  return error && error.error ? error.error.code : "";
}

function errorMessage(error, fallback) {
  return error && error.error && error.error.message ? error.error.message : fallback;
}

function isUserCancel(error) {
  return Boolean(error && /cancel/i.test(error.errMsg || ""));
}

async function uploadSampleWithRetry(image, productId, context) {
  try {
    return await uploadProductImage(image.filePath, productId, {
      ...context,
      source: image.source
    });
  } catch (error) {
    return uploadProductImage(image.filePath, productId, {
      ...context,
      source: image.source
    });
  }
}
