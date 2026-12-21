export interface NasEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size: number;
  modifiedAt: string;
  pendingDeleteCount: number;
}

export interface NasPublicUser {
  id: string;
  username: string;
  displayName: string;
  role: "admin" | "user";
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DeleteRequestItem {
  id: string;
  filePath: string;
  fileName: string;
  requesterName: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  resolvedAt?: string;
  resolvedBy?: string;
  adminNote?: string;
}
