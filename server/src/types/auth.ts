export type EmployeeRole = "owner" | "manager" | "clerk";

export type AuthStore = {
  storeId: string;
  storeName: string;
  inviteCode?: string;
};

export type AuthEmployee = {
  employeeId: string;
  displayName?: string;
  role: EmployeeRole;
  store: AuthStore | null;
};

export type AuthContext = {
  employeeId: string;
  storeId?: string;
  role: EmployeeRole;
};

export type AuthSessionRecord = {
  tokenHash: string;
  expiresAt: string;
  employeeId: string;
};

export type AuthEmployeeRecord = {
  employeeId: string;
  openId: string;
  unionId?: string;
  displayName?: string;
  storeId?: string;
  role: EmployeeRole;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AuthStoreRecord = {
  storeId: string;
  storeName: string;
  inviteCode: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

export type AuthState = {
  version: 1;
  stores: AuthStoreRecord[];
  employees: AuthEmployeeRecord[];
  sessions: AuthSessionRecord[];
};
