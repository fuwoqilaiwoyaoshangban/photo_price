import { createHash, randomBytes } from "node:crypto";
import { nanoid } from "nanoid";
import type { AuthEmployee, AuthEmployeeRecord, AuthStoreRecord } from "../types/auth.js";
import { AppError } from "../utils/appError.js";
import { authStore } from "./authStore.js";

const sessionDays = positiveNumber(process.env.AUTH_SESSION_DAYS, 30);

export const authService = {
  async loginWithWechat(code: string) {
    const identity = await exchangeWechatCode(code);
    const employee = await authStore.upsertEmployee(identity.openId, identity.unionId);
    if (!employee.active) {
      throw new AppError(403, "EMPLOYEE_DISABLED", "员工账号已停用，请联系店铺管理员");
    }

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + sessionDays * 24 * 60 * 60 * 1000).toISOString();
    await authStore.saveSession({
      tokenHash: hashToken(token),
      expiresAt,
      employeeId: employee.employeeId
    });
    const record = await authStore.getEmployee(employee.employeeId);
    if (!record) {
      throw new AppError(500, "EMPLOYEE_NOT_FOUND", "员工账号创建失败");
    }
    return { token, expiresAt, employee: toPublicEmployee(record.employee, record.store) };
  },

  async authenticate(token: string) {
    return authStore.findSession(hashToken(token));
  },

  async getEmployee(employeeId: string) {
    const record = await authStore.getEmployee(employeeId);
    if (!record) {
      throw new AppError(401, "SESSION_INVALID", "登录状态已失效，请重新登录");
    }
    return toPublicEmployee(record.employee, record.store);
  },

  async createStore(employeeId: string, storeName: string) {
    const record = await authStore.createStore(employeeId, storeName);
    return toPublicEmployee(record.employee, record.store);
  },

  async bindStore(employeeId: string, inviteCode: string, displayName?: string) {
    const record = await authStore.bindEmployee(employeeId, normalizeInviteCode(inviteCode), displayName);
    return toPublicEmployee(record.employee, record.store);
  },

  async rotateInviteCode(employeeId: string) {
    const store = await authStore.rotateInviteCode(employeeId);
    return { storeId: store.storeId, storeName: store.storeName, inviteCode: store.inviteCode };
  }
};

function toPublicEmployee(employee: AuthEmployeeRecord, store: AuthStoreRecord | null): AuthEmployee {
  const canManageStore = ["owner", "manager"].includes(employee.role);
  return {
    employeeId: employee.employeeId,
    displayName: employee.displayName,
    role: employee.role,
    store: store ? {
      storeId: store.storeId,
      storeName: store.storeName,
      inviteCode: canManageStore ? store.inviteCode : undefined
    } : null
  };
}

async function exchangeWechatCode(code: string) {
  if (process.env.NODE_ENV !== "production" && process.env.WECHAT_LOGIN_MOCK_ENABLED === "true") {
    return { openId: `mock_${createHash("sha256").update(code).digest("hex").slice(0, 24)}` };
  }

  const appId = process.env.WECHAT_APP_ID;
  const appSecret = process.env.WECHAT_APP_SECRET;
  if (!appId || !appSecret) {
    throw new AppError(503, "WECHAT_LOGIN_NOT_CONFIGURED", "服务端尚未配置微信登录");
  }

  const url = new URL("https://api.weixin.qq.com/sns/jscode2session");
  url.searchParams.set("appid", appId);
  url.searchParams.set("secret", appSecret);
  url.searchParams.set("js_code", code);
  url.searchParams.set("grant_type", "authorization_code");

  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  } catch (_error) {
    throw new AppError(502, "WECHAT_API_UNAVAILABLE", "微信登录服务暂时不可用，请稍后重试");
  }
  if (!response.ok) {
    throw new AppError(502, "WECHAT_API_UNAVAILABLE", "微信登录服务响应异常");
  }
  const payload = await response.json() as {
    openid?: string;
    unionid?: string;
    errcode?: number;
    errmsg?: string;
  };
  if (!payload.openid) {
    console.warn("WeChat code exchange failed", payload.errcode, payload.errmsg);
    throw new AppError(401, "WECHAT_LOGIN_FAILED", "微信登录凭证无效，请重新打开小程序");
  }
  return { openId: payload.openid, unionId: payload.unionid };
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function normalizeInviteCode(value: string) {
  return value.replace(/\s/g, "").toUpperCase();
}

function positiveNumber(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
