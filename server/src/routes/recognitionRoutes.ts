import { Router } from "express";
import {
  createRecognition,
  confirmRecognition,
  getRecognition,
  getRecognitionHistory,
  submitFeedback
} from "../controllers/recognitionController.js";
import { imageUpload } from "../middleware/imageUpload.js";

export const recognitionRouter = Router();

recognitionRouter.post("/", imageUpload.single("image"), createRecognition);
recognitionRouter.get("/history", getRecognitionHistory);
recognitionRouter.post("/:id/confirm", confirmRecognition);
recognitionRouter.get("/:id", getRecognition);
recognitionRouter.post("/:id/feedback", submitFeedback);
