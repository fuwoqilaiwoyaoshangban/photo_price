import { Router } from "express";
import { addProductImage, createProduct, listProducts } from "../controllers/productController.js";
import { imageUpload } from "../middleware/imageUpload.js";

export const productRouter = Router();

productRouter.post("/", imageUpload.single("image"), createProduct);
productRouter.post("/:id/images", imageUpload.single("image"), addProductImage);
productRouter.get("/", listProducts);
