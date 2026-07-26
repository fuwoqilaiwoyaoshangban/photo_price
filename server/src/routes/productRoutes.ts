import { Router } from "express";
import { createProduct, listProducts } from "../controllers/productController.js";
import { imageUpload } from "../middleware/imageUpload.js";

export const productRouter = Router();

productRouter.post("/", imageUpload.single("image"), createProduct);
productRouter.get("/", listProducts);
