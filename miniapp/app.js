App({
  globalData: {
    authToken: "",
    employee: null,
    storeId: "",
    storeName: "",
    recognitionImages: {},
    recognitionSources: {},
    pendingProductImage: null
  },

  onLaunch() {
    this.globalData.authToken = wx.getStorageSync("authToken") || "";
    this.ensureLogin();
  },

  ensureLogin(force = false) {
    if (this.loginPromise && !force) {
      return this.loginPromise;
    }

    this.loginPromise = this.login(force).finally(() => {
      this.loginPromise = null;
    });
    return this.loginPromise;
  },

  async login(force) {
    const { request } = require("./utils/api");
    const storedToken = wx.getStorageSync("authToken") || "";
    if (storedToken && !force) {
      this.globalData.authToken = storedToken;
      try {
        const current = await request("/auth/me");
        this.applyEmployee(current.employee, storedToken);
        return current.employee;
      } catch (error) {
        if (errorCode(error) !== "SESSION_INVALID" && errorCode(error) !== "AUTH_REQUIRED") {
          throw error;
        }
        this.clearSession();
      }
    }

    const code = await wechatLoginCode();
    const session = await request("/auth/wechat-login", {
      method: "POST",
      auth: false,
      data: { code }
    });
    wx.setStorageSync("authToken", session.token);
    this.applyEmployee(session.employee, session.token);
    return session.employee;
  },

  applyEmployee(employee, token) {
    const store = employee && employee.store;
    this.globalData.authToken = token || this.globalData.authToken;
    this.globalData.employee = employee || null;
    this.globalData.storeId = store ? store.storeId : "";
    this.globalData.storeName = store ? store.storeName : "";
  },

  updateEmployee(employee) {
    this.applyEmployee(employee, this.globalData.authToken);
  },

  updateStoreInviteCode(inviteCode) {
    if (this.globalData.employee && this.globalData.employee.store) {
      this.globalData.employee.store.inviteCode = inviteCode;
    }
  },

  clearSession() {
    wx.removeStorageSync("authToken");
    this.applyEmployee(null, "");
  }
});

function wechatLoginCode() {
  return new Promise((resolve, reject) => {
    wx.login({
      success(result) {
        if (result.code) {
          resolve(result.code);
          return;
        }
        reject(new Error("微信登录未返回有效凭证"));
      },
      fail: reject
    });
  });
}

function errorCode(error) {
  return error && error.error ? error.error.code : "";
}
