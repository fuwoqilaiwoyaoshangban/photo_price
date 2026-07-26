import multer from "multer";
import { AppError } from "../utils/appError.js";

export const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024
  },
  fileFilter(_req, file, callback) {
    if (["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(null, true);
      return;
    }

    callback(new AppError(415, "IMAGE_TYPE_UNSUPPORTED", "仅支持 JPG、PNG 和 WebP 图片"));
  }
});
