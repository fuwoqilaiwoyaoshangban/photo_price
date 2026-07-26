const { API_BASE_URL } = require("./config");

function uploadRecognition(filePath, source, userId) {
  return new Promise((resolve, reject) => {
    wx.uploadFile({
      url: `${API_BASE_URL}/recognitions`,
      filePath,
      name: "image",
      formData: {
        source,
        userId
      },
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
  request
};
