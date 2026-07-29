const { API_BASE_URL } = require("./config");

function upload(filePath, path, formData) {
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: `${API_BASE_URL}${path}`,
      filePath,
      name: "image",
      formData,
      success(res) {
        try {
          const data = JSON.parse(res.data);
          if (res.statusCode >= 400) {
            reject(data);
            return;
          }
          resolve(data);
        } catch (error) {
          reject(error);
        }
      },
      fail: reject
    });
  });
}

function uploadRecognition(filePath, source, userId, storeId, options = {}) {
  return upload(filePath, "/recognitions", {
    source,
    userId,
    storeId,
    evaluationMode: options.evaluationMode ? "true" : "false",
    cropApplied: options.cropApplied ? "true" : "false"
  });
}

function uploadProduct(filePath, input) {
  return upload(filePath, "/products", {
    source: input.source,
    userId: input.userId,
    storeId: input.storeId,
    name: input.name || "",
    price: String(input.price)
  });
}

function uploadProductImage(filePath, productId, input) {
  return upload(filePath, `/products/${encodeURIComponent(productId)}/images`, {
    source: input.source,
    userId: input.userId,
    storeId: input.storeId
  });
}

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${API_BASE_URL}${path}`,
      method: options.method || "GET",
      data: options.data || {},
      success(res) {
        if (res.statusCode >= 400) {
          reject(res.data);
          return;
        }
        resolve(res.data);
      },
      fail: reject
    });
  });
}

module.exports = {
  uploadRecognition,
  uploadProduct,
  uploadProductImage,
  request
};
