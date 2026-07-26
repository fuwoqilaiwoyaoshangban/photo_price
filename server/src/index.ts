import "dotenv/config";
import cors from "cors";
import express from "express";
import { recognitionRouter } from "./routes/recognitionRoutes.js";

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json());
app.use("/uploads", express.static("uploads"));
app.use("/v1/recognitions", recognitionRouter);

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.listen(port, () => {
  console.log(`Photo Price API listening on http://localhost:${port}`);
});
