const resolvedPaths = Object.create(null);
const pendingRequests = Object.create(null);

function resolveImagePath(source) {
  if (!source || !/^https?:\/\//i.test(source)) {
    return Promise.resolve(source || "");
  }
  if (resolvedPaths[source]) {
    return Promise.resolve(resolvedPaths[source]);
  }
  if (pendingRequests[source]) {
    return pendingRequests[source];
  }

  const request = new Promise((resolve, reject) => {
    wx.getImageInfo({
      src: source,
      success(result) {
        resolvedPaths[source] = result.path;
        resolve(result.path);
      },
      fail: reject
    });
  });
  pendingRequests[source] = request;
  const clearPending = () => {
    if (pendingRequests[source] === request) {
      delete pendingRequests[source];
    }
  };
  request.then(clearPending, clearPending);

  return request;
}

function previewImage(current, urls) {
  const availableUrls = (urls || []).filter(Boolean);
  if (!current || !availableUrls.length) {
    wx.showToast({ title: "图片暂不可用", icon: "none" });
    return;
  }

  wx.previewImage({
    current,
    urls: availableUrls,
    fail() {
      wx.showToast({ title: "图片预览失败", icon: "none" });
    }
  });
}

module.exports = {
  previewImage,
  resolveImagePath
};
