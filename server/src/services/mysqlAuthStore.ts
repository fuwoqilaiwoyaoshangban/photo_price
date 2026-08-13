import { nanoid } from "nanoid";
import type { EmployeeRole } from "../types/auth.js";
import { AppError } from "../utils/appError.js";
import { prisma } from "./prismaClient.js";

const employeeInclude = { store: true } as const;

export const mysqlAuthStore = {
  async upsertEmployee(openId: string, unionId?: string) {
    return prisma.employee.upsert({
      where: { openId },
      create: { id: `emp_${nanoid(12)}`, openId, unionId },
      update: unionId ? { unionId } : {},
      include: { store: true }
    }).then(({ store: _store, ...employee }) => toEmployee(employee));
  },

  async saveSession(session: { tokenHash: string; expiresAt: string; employeeId: string }) {
    await prisma.$transaction([
      prisma.authSession.deleteMany({ where: { expiresAt: { lte: new Date() } } }),
      prisma.authSession.create({
        data: {
          id: `session_${nanoid(12)}`,
          employeeId: session.employeeId,
          tokenHash: session.tokenHash,
          expiresAt: new Date(session.expiresAt)
        }
      })
    ]);
  },

  async findSession(tokenHash: string) {
    const session = await prisma.authSession.findFirst({
      where: { tokenHash, expiresAt: { gt: new Date() }, employee: { active: true } },
      include: { employee: { include: employeeInclude } }
    });
    return session ? splitEmployee(session.employee) : null;
  },

  async getEmployee(employeeId: string) {
    const employee = await prisma.employee.findUnique({
      where: { id: employeeId },
      include: employeeInclude
    });
    return employee ? splitEmployee(employee) : null;
  },

  async createStore(employeeId: string, storeName: string, preferredStoreId?: string) {
    return prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({ where: { id: employeeId } });
      if (!employee?.active) {
        throw new AppError(401, "SESSION_INVALID", "登录状态已失效，请重新登录");
      }
      if (employee.storeId) {
        throw new AppError(409, "EMPLOYEE_ALREADY_BOUND", "当前员工已经绑定店铺");
      }
      const storeId = preferredStoreId || `store_${nanoid(12)}`;
      const store = await tx.store.create({
        data: { id: storeId, name: storeName, inviteCode: await uniqueInviteCode() }
      }).catch((error) => {
        if ((error as { code?: string }).code === "P2002") {
          throw new AppError(409, "STORE_ID_EXISTS", "该历史店铺标识已经绑定");
        }
        throw error;
      });
      const updated = await tx.employee.update({
        where: { id: employeeId },
        data: { storeId, role: "owner" }
      });
      return { employee: toEmployee(updated), store: toStore(store) };
    });
  },

  async bindEmployee(employeeId: string, inviteCode: string, displayName?: string) {
    return prisma.$transaction(async (tx) => {
      const employee = await tx.employee.findUnique({ where: { id: employeeId } });
      if (!employee?.active) {
        throw new AppError(401, "SESSION_INVALID", "登录状态已失效，请重新登录");
      }
      if (employee.storeId) {
        throw new AppError(409, "EMPLOYEE_ALREADY_BOUND", "当前员工已经绑定店铺");
      }
      const store = await tx.store.findFirst({ where: { inviteCode, active: true } });
      if (!store) {
        throw new AppError(404, "INVITE_CODE_INVALID", "店铺邀请码无效或已更新");
      }
      const updated = await tx.employee.update({
        where: { id: employeeId },
        data: { storeId: store.id, displayName: displayName || employee.displayName, role: "clerk" }
      });
      return { employee: toEmployee(updated), store: toStore(store) };
    });
  },

  async rotateInviteCode(employeeId: string) {
    const employee = await prisma.employee.findUnique({ where: { id: employeeId } });
    if (!employee?.active || !employee.storeId || !["owner", "manager"].includes(employee.role)) {
      throw new AppError(403, "STORE_ADMIN_REQUIRED", "仅店主或管理员可以更新邀请码");
    }
    const store = await prisma.store.update({
      where: { id: employee.storeId },
      data: { inviteCode: await uniqueInviteCode() }
    });
    return toStore(store);
  }
};

async function uniqueInviteCode() {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const value = nanoid(10).replace(/[-_]/g, "").toUpperCase().slice(0, 8);
    if (value.length === 8 && !(await prisma.store.findUnique({ where: { inviteCode: value } }))) {
      return value;
    }
  }
  throw new Error("Unable to generate a unique store invite code");
}

function splitEmployee(employee: Parameters<typeof toEmployee>[0] & { store: Parameters<typeof toStore>[0] | null }) {
  const { store, ...record } = employee;
  return { employee: toEmployee(record), store: store ? toStore(store) : null };
}

function toEmployee(employee: {
  id: string; openId: string; unionId: string | null; displayName: string | null;
  storeId: string | null; role: string; active: boolean; createdAt: Date; updatedAt: Date;
}) {
  return {
    employeeId: employee.id,
    openId: employee.openId,
    unionId: employee.unionId || undefined,
    displayName: employee.displayName || undefined,
    storeId: employee.storeId || undefined,
    role: employee.role as EmployeeRole,
    active: employee.active,
    createdAt: employee.createdAt.toISOString(),
    updatedAt: employee.updatedAt.toISOString()
  };
}

function toStore(store: {
  id: string; name: string; inviteCode: string; active: boolean; createdAt: Date; updatedAt: Date;
}) {
  return {
    storeId: store.id,
    storeName: store.name,
    inviteCode: store.inviteCode,
    active: store.active,
    createdAt: store.createdAt.toISOString(),
    updatedAt: store.updatedAt.toISOString()
  };
}
