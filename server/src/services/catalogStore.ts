import type { CatalogStore } from "../types/catalogStore.js";
import { jsonCatalogStore } from "./jsonCatalogStore.js";
import { mysqlCatalogStore } from "./mysqlCatalogStore.js";

export const activeDataProvider = process.env.DATA_PROVIDER ||
  (process.env.NODE_ENV === "production" ? "mysql" : "json");

if (!["json", "mysql"].includes(activeDataProvider)) {
  throw new Error(`Unsupported DATA_PROVIDER: ${activeDataProvider}`);
}

export const catalogStore: CatalogStore = activeDataProvider === "mysql"
  ? mysqlCatalogStore
  : jsonCatalogStore;
