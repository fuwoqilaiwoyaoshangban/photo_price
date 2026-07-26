import { Router } from "express";
import multer from "multer";
import {
  createRecognition,
  getRecognition,
  getRecognitionHistory,
  submitFeedback
} from "../controllers/recognitionController.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024
  }
});

export const recognitionRouter = Router();

recognitionRouter.post("/", upload.single("image"), createRecognition);
recognitionRouter.get("/history", getRecognitionHistory);
recognitionRouter.get("/:id", getRecognition);
recognitionRouter.post("/:id/feedback", submitFeedback);
