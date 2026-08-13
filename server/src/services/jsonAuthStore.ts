import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { authDataFile } from "../config/paths.js";
import type {
  AuthEmployeeRecord,
  AuthSessionRecord,
  AuthState,
  AuthStoreRecord
} from "../types/auth.js";
import { AppError } from "../utils/appError.js";

const emptyState = (): AuthState => ({ version: 1, stores: [], employees: [], sessions: [] });
let statePromise: Promise<AuthState> | null = null;
let operationQueue: Promise<unknown> = Promise.resolve();

export const jsonAuthStore = {
  async upsertEmployee(openId: string, unionId?: string) {
    return mutate((state) => {
      const existing = state.employees.find((item) => item.openId === openId);
      const now = new Date().toISOString();
      if (existing) {
        existing.unionId = unionId || existing.unionId;
        existing.updatedAt = now;
        return existing;
      }
      const employee: AuthEmployeeRecord = {
        employeeId: `emp_${nanoid(12)}`,
        openId,
        unionId,
        role: "clerk",
        active: true,
        createdAt: now,
        updatedAt: now
      };
      state.employees.push(employee);
      return employee;
    });
  },

  async saveSession(session: AuthSessionRecord) {
    await mutate((state) => {
      const now = Date.now();
      state.sessions = state.sessions.filter((item) => new Date(item.expiresAt).getTime() > now);
      state.sessions.push(session);
    });
  },

  async findSession(tokenHash: string) {
    const state = await snapshot();
    const session = state.sessions.find((item) => item.tokenHash === tokenHash);
    if (!session || new Date(session.expiresAt).getTime() <= Date.now()) {
      return null;
    }
    const employee = state.employees.find((item) => item.employeeId === session.employeeId);
    if (!employee || !employee.active) {
      return null;
    }
    const store = employee.storeId
      ? state.stores.find((item) => item.storeId === employee.storeId && item.active) || null
      : null;
    return { employee, store };
  },

  async getEmployee(employeeId: string) {
    const state = await snapshot();
    const employee = state.employees.find((item) => item.employeeId === employeeId);
    if (!employee) {
      return null;
    }
    const store = employee.storeId
      ? state.stores.find((item) => item.storeId === employee.storeId && item.active) || null
      : null;
    return { employee, store };
  },

  async createStore(employeeId: string, storeName: string, preferredStoreId?: string) {
    return mutate((state) => {
      const employee = state.employees.find((item) => item.employeeId === employeeId && item.active);
      if (!employee) {
        throw new AppError(401, "SESSION_INVALID", "登录状态已失效，请重新登录");
      }
      if (employee.storeId) {
        throw new AppError(409, "EMPLOYEE_ALREADY_BOUND", "当前员工已经绑定店铺");
      }
      const storeId = preferredStoreId || `store_${nanoid(12)}`;
      if (state.stores.some((item) => item.storeId === storeId)) {
        throw new AppError(409, "STORE_ID_EXISTS", "该历史店铺标识已经绑定");
      }
      const now = new Date().toISOString();
      const store: AuthStoreRecord = {
        storeId,
        storeName,
        inviteCode: uniqueInviteCode(state),
        active: true,
        createdAt: now,
        updatedAt: now
      };
      state.stores.push(store);
      employee.storeId = storeId;
      employee.role = "owner";
      employee.updatedAt = now;
      return { employee, store };
    });
  },

  async bindEmployee(employeeId: string, inviteCode: string, displayName?: string) {
    return mutate((state) => {
      const employee = state.employees.find((item) => item.employeeId === employeeId && item.active);
      if (!employee) {
        throw new AppError(401, "SESSION_INVALID", "登录状态已失效，请重新登录");
      }
      if (employee.storeId) {
        throw new AppError(409, "EMPLOYEE_ALREADY_BOUND", "当前员工已经绑定店铺");
      }
      const store = state.stores.find(
        (item) => item.inviteCode === inviteCode && item.active
      );
      if (!store) {
        throw new AppError(404, "INVITE_CODE_INVALID", "店铺邀请码无效或已更新");
      }
      employee.storeId = store.storeId;
      employee.displayName = displayName || employee.displayName;
      employee.role = "clerk";
      employee.updatedAt = new Date().toISOString();
      return { employee, store };
    });
  },

  async rotateInviteCode(employeeId: string) {
    return mutate((state) => {
      const employee = state.employees.find((item) => item.employeeId === employeeId && item.active);
      if (!employee?.storeId || !["owner", "manager"].includes(employee.role)) {
        throw new AppError(403, "STORE_ADMIN_REQUIRED", "仅店主或管理员可以更新邀请码");
      }
      const store = state.stores.find((item) => item.storeId === employee.storeId && item.active);
      if (!store) {
        throw new AppError(404, "STORE_NOT_FOUND", "店铺不存在或已停用");
      }
      store.inviteCode = uniqueInviteCode(state);
      store.updatedAt = new Date().toISOString();
      return store;
    });
  }
};

function uniqueInviteCode(state: AuthState) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const value = nanoid(10).replace(/[-_]/g, "").toUpperCase().slice(0, 8);
    if (value.length === 8 && !state.stores.some((item) => item.inviteCode === value)) {
      return value;
    }
  }
  throw new Error("Unable to generate a unique store invite code");
}

async function snapshot() {
  await operationQueue;
  return loadState();
}

async function mutate<T>(callback: (state: AuthState) => T | Promise<T>): Promise<T> {
  const operation = operationQueue.then(async () => {
    const state = await loadState();
    const result = await callback(state);
    await mkdir(path.dirname(authDataFile), { recursive: true });
    await writeFile(authDataFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
    return result;
  });
  operationQueue = operation.catch(() => undefined);
  return operation;
}

async function loadState() {
  if (!statePromise) {
    statePromise = readState();
  }
  return statePromise;
}

async function readState(): Promise<AuthState> {
  try {
    const raw = await readFile(authDataFile, "utf8");
    const value = JSON.parse(raw) as Partial<AuthState>;
    return {
      version: 1,
      stores: Array.isArray(value.stores) ? value.stores : [],
      employees: Array.isArray(value.employees) ? value.employees : [],
      sessions: Array.isArray(value.sessions) ? value.sessions : []
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return emptyState();
    }
    throw error;
  }
}
