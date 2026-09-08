import { Router } from "express";
import {
  addProductImage,
  createProduct,
  findProductById,
  listProducts,
  lookupProductByBarcode,
  searchProducts
} from "../controllers/productController.js";
import { imageUpload } from "../middleware/imageUpload.js";

export const productRouter = Router();

productRouter.get("/search", searchProducts);
productRouter.get("/by-barcode", lookupProductByBarcode);
productRouter.get("/:id", findProductById);
productRouter.post("/", imageUpload.single("image"), createProduct);
productRouter.post("/:id/images", imageUpload.single("image"), addProductImage);
productRouter.get("/", listProducts);
