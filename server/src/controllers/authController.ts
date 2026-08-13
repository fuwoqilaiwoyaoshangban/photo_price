import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { authService } from "../services/authService.js";

const loginSchema = z.object({
  code: z.string().trim().min(1, "微信登录凭证不能为空").max(256)
});

const bindSchema = z.object({
  inviteCode: z.string().trim().min(6, "请输入有效的店铺邀请码").max(32),
  displayName: z.string().trim().max(100).optional()
});

const createStoreSchema = z.object({
  storeName: z.string().trim().min(1, "店铺名称不能为空").max(100)
});

export async function wechatLogin(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = loginSchema.parse(req.body);
    res.json(await authService.loginWithWechat(payload.code));
  } catch (error) {
    next(error);
  }
}

export async function getCurrentEmployee(req: Request, res: Response, next: NextFunction) {
  try {
    res.json({ employee: await authService.getEmployee(req.auth!.employeeId) });
  } catch (error) {
    next(error);
  }
}

export async function bindStore(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = bindSchema.parse(req.body);
    const employee = await authService.bindStore(
      req.auth!.employeeId,
      payload.inviteCode,
      payload.displayName
    );
    res.json({ employee });
  } catch (error) {
    next(error);
  }
}

export async function createStore(req: Request, res: Response, next: NextFunction) {
  try {
    const payload = createStoreSchema.parse(req.body);
    const employee = await authService.createStore(
      req.auth!.employeeId,
      payload.storeName
    );
    res.status(201).json({ employee });
  } catch (error) {
    next(error);
  }
}

export async function rotateInviteCode(req: Request, res: Response, next: NextFunction) {
  try {
    res.json({ store: await authService.rotateInviteCode(req.auth!.employeeId) });
  } catch (error) {
    next(error);
  }
}
