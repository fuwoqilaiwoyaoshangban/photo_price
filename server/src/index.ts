import "dotenv/config";
import cors from "cors";
import express from "express";
import { uploadsDir } from "./config/paths.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { productRouter } from "./routes/productRoutes.js";
import { recognitionRouter } from "./routes/recognitionRoutes.js";
import { usesLocalStorage } from "./services/storageService.js";

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json());
if (usesLocalStorage) {
  app.use("/uploads", express.static(uploadsDir));
}
app.use("/v1/products", productRouter);
app.use("/v1/recognitions", recognitionRouter);

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.use(errorHandler);

app.listen(port, () => {
  console.log(`Photo Price API listening on http://localhost:${port}`);
});
