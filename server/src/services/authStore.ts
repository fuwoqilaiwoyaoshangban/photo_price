import { activeDataProvider } from "./catalogStore.js";
import { jsonAuthStore } from "./jsonAuthStore.js";
import { mysqlAuthStore } from "./mysqlAuthStore.js";

export const authStore = activeDataProvider === "mysql" ? mysqlAuthStore : jsonAuthStore;
