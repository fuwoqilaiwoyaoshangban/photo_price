const { API_BASE_URL } = require("./config");
const REQUEST_TIMEOUT = 45000;

function upload(filePath, path, formData) {
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: `${API_BASE_URL}${path}`,
      filePath,
      name: "image",
      formData,
      header: authHeader(),
      timeout: REQUEST_TIMEOUT,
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
      fail(error) {
        reject(toNetworkError(error, "图片上传失败，请检查网络后重试。"));
      }
    });
  });
}

function uploadRecognition(filePath, source, options = {}) {
  return upload(filePath, "/recognitions", {
    source,
    evaluationMode: options.evaluationMode ? "true" : "false",
    cropApplied: options.cropApplied ? "true" : "false"
  });
}

function uploadProduct(filePath, input) {
  return upload(filePath, "/products", {
    source: input.source,
    name: input.name || "",
    barcode: input.barcode || "",
    price: String(input.price)
  });
}

function recordProduct(payload) {
  return request("/products", {
    method: "POST",
    data: payload
  });
}

function lookupProductByBarcode(code) {
  return request(`/products/by-barcode?code=${encodeURIComponent(code)}`);
}

function searchProducts(keyword) {
  return request("/products/search", {
    data: { q: keyword, page: 1, pageSize: 20 }
  });
}

function getProduct(productId) {
  return request(`/products/${encodeURIComponent(productId)}`);
}

function uploadProductImage(filePath, productId, input) {
  return upload(filePath, `/products/${encodeURIComponent(productId)}/images`, {
    source: input.source
  });
}

function request(path, options = {}) {
  return new Promise((resolve, reject) => {
    wx.request({
      url: `${API_BASE_URL}${path}`,
      method: options.method || "GET",
      data: options.data || {},
      header: {
        ...authHeader(options.auth !== false),
        ...(options.header || {})
      },
      timeout: REQUEST_TIMEOUT,
      success(res) {
        if (res.statusCode >= 400) {
          reject(res.data);
          return;
        }
        resolve(res.data);
      },
      fail(error) {
        reject(toNetworkError(error, "请求失败，请检查网络后重试。"));
      }
    });
  });
}

function authHeader(enabled = true) {
  if (!enabled) {
    return {};
  }
  const token = wx.getStorageSync("authToken");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function toNetworkError(error, fallback) {
  const detail = error && error.errMsg ? error.errMsg : "";
  let message = fallback;
  if (/timeout/i.test(detail)) {
    message = "请求超时，请检查手机网络后重试。";
  } else if (/domain list|url not in domain/i.test(detail)) {
    message = "接口域名未通过微信校验，请检查小程序合法域名配置。";
  } else if (/ssl|certificate/i.test(detail)) {
    message = "接口 HTTPS 证书校验失败，请检查服务器证书。";
  }
  return {
    error: {
      code: "NETWORK_ERROR",
      message
    },
    cause: error
  };
}

module.exports = {
  uploadRecognition,
  uploadProduct,
  uploadProductImage,
  recordProduct,
  lookupProductByBarcode,
  searchProducts,
  getProduct,
  request
};
