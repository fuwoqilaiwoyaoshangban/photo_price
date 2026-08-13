import { fileURLToPath } from "node:url";
import path from "node:path";

export const serverRoot = fileURLToPath(new URL("../..", import.meta.url));
export const uploadsDir = process.env.UPLOADS_DIR
  ? path.resolve(process.env.UPLOADS_DIR)
  : path.join(serverRoot, "uploads");
export const catalogDataFile = process.env.CATALOG_DATA_FILE
  ? path.resolve(process.env.CATALOG_DATA_FILE)
  : path.join(serverRoot, "data", "catalog.json");
export const authDataFile = process.env.AUTH_DATA_FILE
  ? path.resolve(process.env.AUTH_DATA_FILE)
  : path.join(serverRoot, "data", "auth.json");
