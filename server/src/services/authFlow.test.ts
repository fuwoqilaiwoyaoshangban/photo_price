import assert from "node:assert/strict";
import { test } from "node:test";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

test("binds multiple employees to the same server-owned store", async () => {
  const testDataFile = path.join(path.dirname(fileURLToPath(import.meta.url)), "auth-flow-test.json");
  process.env.AUTH_DATA_FILE = testDataFile;
  const { jsonAuthStore } = await import("./jsonAuthStore.js");
  try {
    const first = await jsonAuthStore.upsertEmployee("auth-test-owner");
    const owner = await jsonAuthStore.createStore(first.employeeId, "认证测试店");
    const second = await jsonAuthStore.upsertEmployee("auth-test-clerk");
    const clerk = await jsonAuthStore.bindEmployee(second.employeeId, owner.store.inviteCode, "测试员工");

    assert.equal(owner.employee.storeId, owner.store.storeId);
    assert.equal(clerk.employee.storeId, owner.store.storeId);
    assert.equal(owner.employee.role, "owner");
    assert.equal(clerk.employee.role, "clerk");
    assert.notEqual(owner.store.inviteCode, "");

    const ownerSession = await jsonAuthStore.getEmployee(owner.employee.employeeId);
    const clerkSession = await jsonAuthStore.getEmployee(clerk.employee.employeeId);
    assert.equal(ownerSession?.store?.storeId, clerkSession?.store?.storeId);
  } finally {
    await unlink(testDataFile).catch(() => undefined);
  }
});
