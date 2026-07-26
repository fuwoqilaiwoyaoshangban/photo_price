import { Router } from "express";
import {
  createRecognition,
  getRecognition,
  getRecognitionHistory,
  submitFeedback
} from "../controllers/recognitionController.js";
import { imageUpload } from "../middleware/imageUpload.js";

export const recognitionRouter = Router();

recognitionRouter.post("/", imageUpload.single("image"), createRecognition);
recognitionRouter.get("/history", getRecognitionHistory);
recognitionRouter.get("/:id", getRecognition);
recognitionRouter.post("/:id/feedback", submitFeedback);
