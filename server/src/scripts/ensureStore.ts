import "dotenv/config";
import { authStore } from "../services/authStore.js";

const storeId = process.env.STORE_ID?.trim();
const storeName = process.env.STORE_NAME?.trim();
const employeeId = process.env.EMPLOYEE_ID?.trim();

if (!storeId || !storeName || !employeeId) {
  throw new Error("STORE_ID, STORE_NAME and EMPLOYEE_ID are required");
}

const existingEmployee = await authStore.getEmployee(employeeId);
if (!existingEmployee) {
  throw new Error(`Employee ${employeeId} was not found. Log in once before running this script.`);
}

const result = await authStore.createStore(employeeId, storeName, storeId);
console.log(JSON.stringify({
  storeId: result.store.storeId,
  storeName: result.store.storeName,
  inviteCode: result.store.inviteCode
}, null, 2));
