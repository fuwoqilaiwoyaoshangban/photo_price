const app = getApp();
const { uploadRecognition, request } = require("../../utils/api");
const { previewImage, resolveImagePath } = require("../../utils/image");

Page({
  data: {
    storeId: "",
    products: [],
    productNames: [],
    selectedProductIndex: -1,
    selectedProductName: "",
    selectedImage: "",
    selectedSource: "camera",
    cropApplied: false,
    result: null,
    candidates: [],
    sampleImageUrl: "",
    outcomeText: "",
    confidenceText: "",
    evaluating: false,
    labeling: false,
    labeled: false,
    labelText: "",
    message: "",
    stats: emptyStats()
  },

  onShow() {
    const storeId = app.globalData.storeId || "";
    if (!storeId) {
      wx.showToast({ title: "请先设置店铺码", icon: "none" });
      wx.navigateBack();
      return;
    }
    this.setData({ storeId });
    this.loadData();
  },

  async loadData() {
    const storeId = encodeURIComponent(this.data.storeId);
    try {
      const [catalog, evaluations] = await Promise.all([
        request(`/products?storeId=${storeId}&page=1&pageSize=50`),
        request(`/recognitions/evaluations?storeId=${storeId}&page=1&pageSize=5`)
      ]);
      const products = catalog.items || [];
      this.setData({
        products,
        productNames: products.map(
          (item) => `${item.productName}（${item.sampleCount || 1} 张样本）`
        ),
        stats: formatStats(evaluations.summary)
      });
      if (!products.length) {
        this.setData({ message: "当前店铺还没有商品，请先完成商品录入。" });
      }
    } catch (error) {
      this.setData({ message: errorMessage(error, "评测数据加载失败，请稍后重试。") });
    }
  },

  captureImage() {
    this.chooseImage("camera");
  },

  chooseFromAlbum() {
    this.chooseImage("album");
  },

  chooseImage(source) {
    if (!this.data.products.length) {
      wx.showToast({ title: "请先录入商品", icon: "none" });
      return;
    }
    this.setData({ message: source === "album" ? "正在打开相册..." : "正在打开相机..." });
    wx.chooseMedia({
      count: 1,
      mediaType: ["image"],
      sourceType: [source],
      sizeType: ["compressed"],
      success: (res) => {
        const selectedImage = res.tempFiles && res.tempFiles[0]
          ? res.tempFiles[0].tempFilePath || res.tempFiles[0].path || ""
          : "";
        if (!selectedImage) {
          this.handleImageSelectionFailure();
          return;
        }
        this.setData({
          selectedImage,
          selectedSource: source,
          cropApplied: false,
          result: null,
          candidates: [],
          sampleImageUrl: "",
          selectedProductIndex: -1,
          selectedProductName: "",
          labeled: false,
          labelText: "",
          message: "照片已选择，请点击开始评测。"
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

  cropSelectedImage() {
    if (!this.data.selectedImage || this.data.evaluating) {
      return;
    }
    if (typeof wx.cropImage !== "function") {
      wx.showToast({ title: "当前微信版本不支持裁剪", icon: "none" });
      return;
    }
    wx.cropImage({
      src: this.data.selectedImage,
      cropScale: "1:1",
      success: (res) => {
        this.setData({ selectedImage: res.tempFilePath, cropApplied: true });
      }
    });
  },

  previewSelectedImage() {
    previewImage(this.data.selectedImage, [this.data.selectedImage]);
  },

  previewResultImage(event) {
    const current = event.currentTarget.dataset.url;
    const urls = [this.data.selectedImage, this.data.sampleImageUrl].filter(Boolean);
    previewImage(current, urls);
  },

  async runEvaluation() {
    if (!this.data.selectedImage) {
      wx.showToast({ title: "请先拍摄商品", icon: "none" });
      return;
    }

    this.setData({ evaluating: true, message: "正在运行识别评测..." });
    try {
      const result = await uploadRecognition(
        this.data.selectedImage,
        this.data.selectedSource,
        app.globalData.anonymousUserId,
        this.data.storeId,
        { evaluationMode: true, cropApplied: this.data.cropApplied }
      );
      const candidates = (result.candidates || []).map((item) => ({
        ...item,
        confidenceText: formatPercent(item.confidence)
      }));
      this.setData({
        result,
        candidates,
        sampleImageUrl: result.matchedImageUrl || "",
        outcomeText: outcomeText(result.evaluationOutcome),
        confidenceText: formatPercent(result.topCandidate.confidence),
        labeled: false,
        labelText: "",
        message: ""
      });
      this.resolveSampleImage(result.recognitionId, result.matchedImageUrl);
    } catch (error) {
      this.setData({ message: errorMessage(error, "识别评测失败，请稍后重试。") });
    } finally {
      this.setData({ evaluating: false });
    }
  },

  async resolveSampleImage(recognitionId, imageUrl) {
    if (!imageUrl) {
      return;
    }
    this.sampleRequestId = recognitionId;
    try {
      const displayUrl = await resolveImagePath(imageUrl);
      if (this.sampleRequestId === recognitionId) {
        this.setData({ sampleImageUrl: displayUrl });
      }
    } catch (error) {
      // Keep the original URL available for preview and retry.
    }
  },

  onProductChange(event) {
    const index = Number(event.detail.value);
    const product = this.data.products[index];
    this.setData({
      selectedProductIndex: index,
      selectedProductName: product ? product.productName : ""
    });
  },

  markCorrect() {
    this.submitLabel("evaluation_correct", this.data.result.topCandidate.productId, "首选商品正确");
  },

  markSelectedProduct() {
    const product = this.data.products[this.data.selectedProductIndex];
    if (!product) {
      wx.showToast({ title: "请选择正确商品", icon: "none" });
      return;
    }
    this.submitLabel("evaluation_wrong", product.productId, `实际商品：${product.productName}`);
  },

  markUnknown() {
    this.submitLabel("evaluation_unknown", "", "确实是未录入商品");
  },

  markUnclear() {
    this.submitLabel("unclear_image", "", "照片不可用");
  },

  async submitLabel(type, selectedProductId, labelText) {
    if (!this.data.result || this.data.labeling || this.data.labeled) {
      return;
    }
    this.setData({ labeling: true });
    try {
      await request(`/recognitions/${this.data.result.recognitionId}/feedback`, {
        method: "POST",
        data: {
          userId: app.globalData.anonymousUserId,
          type,
          selectedProductId: selectedProductId || undefined
        }
      });
      this.setData({ labeled: true, labelText });
      wx.showToast({ title: "评测结果已记录", icon: "success" });
      await this.loadStats();
    } catch (error) {
      wx.showToast({ title: errorMessage(error, "标注失败，请重试"), icon: "none" });
    } finally {
      this.setData({ labeling: false });
    }
  },

  async loadStats() {
    const storeId = encodeURIComponent(this.data.storeId);
    try {
      const data = await request(`/recognitions/evaluations?storeId=${storeId}&page=1&pageSize=1`);
      this.setData({ stats: formatStats(data.summary) });
    } catch (error) {
      // A saved label remains valid even if refreshing the summary fails.
    }
  },

  nextEvaluation() {
    this.sampleRequestId = "";
    this.setData({
      selectedImage: "",
      cropApplied: false,
      result: null,
      candidates: [],
      sampleImageUrl: "",
      selectedProductIndex: -1,
      selectedProductName: "",
      labeled: false,
      labelText: "",
      message: ""
    });
  },

  editLabel() {
    if (!this.data.result) {
      return;
    }
    this.setData({ labeled: false, labelText: "" });
  }
});

function outcomeText(outcome) {
  if (outcome === "auto_match") {
    return "正式查询会自动命中";
  }
  if (outcome === "needs_confirmation") {
    return "正式查询会要求确认";
  }
  return "正式查询会进入商品录入";
}

function emptyStats() {
  return {
    total: 0,
    labeled: 0,
    top1AccuracyText: "--",
    candidateRecallText: "--",
    unknownRejectionText: "--",
    decisionAccuracyText: "--"
  };
}

function formatStats(summary = {}) {
  return {
    ...emptyStats(),
    ...summary,
    top1AccuracyText: formatPercent(summary.top1Accuracy),
    candidateRecallText: formatPercent(summary.candidateRecall),
    unknownRejectionText: formatPercent(summary.unknownRejectionRate),
    decisionAccuracyText: formatPercent(summary.decisionAccuracy)
  };
}

function formatPercent(value) {
  if (value === null || value === undefined || value === "") {
    return "--";
  }
  return Number.isFinite(Number(value)) ? `${Math.round(Number(value) * 100)}%` : "--";
}

function errorMessage(error, fallback) {
  return error && error.error && error.error.message ? error.error.message : fallback;
}

function isUserCancel(error) {
  return Boolean(error && /cancel/i.test(error.errMsg || ""));
}
