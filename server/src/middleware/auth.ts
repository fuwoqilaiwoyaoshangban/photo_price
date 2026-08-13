import type { NextFunction, Request, Response } from "express";
import { authService } from "../services/authService.js";
import { AppError } from "../utils/appError.js";

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const authorization = req.header("authorization") || "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      throw new AppError(401, "AUTH_REQUIRED", "请先完成微信登录");
    }
    const record = await authService.authenticate(match[1]);
    if (!record) {
      throw new AppError(401, "SESSION_INVALID", "登录状态已失效，请重新登录");
    }
    req.auth = {
      employeeId: record.employee.employeeId,
      storeId: record.store?.storeId,
      role: record.employee.role
    };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireStore(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth?.storeId) {
    next(new AppError(403, "STORE_BINDING_REQUIRED", "请先创建店铺或使用邀请码加入店铺"));
    return;
  }
  next();
}

export function authContext(req: Request) {
  if (!req.auth?.employeeId || !req.auth.storeId) {
    throw new AppError(403, "STORE_BINDING_REQUIRED", "请先创建店铺或使用邀请码加入店铺");
  }
  return {
    userId: req.auth.employeeId,
    storeId: req.auth.storeId,
    role: req.auth.role
  };
}
