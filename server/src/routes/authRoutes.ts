import { Router } from "express";
import {
  bindStore,
  createStore,
  getCurrentEmployee,
  rotateInviteCode,
  wechatLogin
} from "../controllers/authController.js";
import { authenticate, requireStore } from "../middleware/auth.js";

export const authRouter = Router();

authRouter.post("/wechat-login", wechatLogin);
authRouter.get("/me", authenticate, getCurrentEmployee);
authRouter.post("/store", authenticate, createStore);
authRouter.post("/store/bind", authenticate, bindStore);
authRouter.post("/store/invite-code", authenticate, requireStore, rotateInviteCode);
