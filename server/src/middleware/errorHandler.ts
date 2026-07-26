import type { ErrorRequestHandler } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { AppError } from "../utils/appError.js";

export const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error instanceof AppError) {
    res.status(error.status).json({
      error: { code: error.code, message: error.message }
    });
    return;
  }

  if (error instanceof ZodError) {
    res.status(400).json({
      error: {
        code: "INVALID_ARGUMENT",
        message: error.issues[0]?.message || "请求参数不正确"
      }
    });
    return;
  }

  if (error instanceof multer.MulterError) {
    const isTooLarge = error.code === "LIMIT_FILE_SIZE";
    res.status(400).json({
      error: {
        code: isTooLarge ? "IMAGE_TOO_LARGE" : "UPLOAD_FAILED",
        message: isTooLarge ? "图片大小不能超过 8MB" : "图片上传失败"
      }
    });
    return;
  }

  console.error(error);
  res.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "服务暂时不可用，请稍后重试" }
  });
};
