"use client";

import { useEffect, useState } from "react";
import {
  CheckCircle2,
  Edit3,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
  XCircle,
} from "lucide-react";
import { DeleteRequestItem, NasPublicUser } from "./types";

interface AdminPanelProps {
  currentUser: NasPublicUser;
  deleteRequests: DeleteRequestItem[];
  onRefreshAll: () => void;
}

export function AdminPanel({
  currentUser,
  deleteRequests,
  onRefreshAll,
}: AdminPanelProps) {
  const [users, setUsers] = useState<NasPublicUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // Add / Edit User Modal state
  const [showUserForm, setShowUserForm] = useState(false);
  const [editingUser, setEditingUser] = useState<NasPublicUser | null>(null);
  const [formUsername, setFormUsername] = useState("");
  const [formDisplayName, setFormDisplayName] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formRole, setFormRole] = useState<"admin" | "user">("user");
  const [formActive, setFormActive] = useState(true);
  const [savingUser, setSavingUser] = useState(false);

  async function fetchUsers() {
    setLoadingUsers(true);
    try {
      const res = await fetch("/api/nas/users");
      const data = await res.json();
      if (res.ok) {
        setUsers(data.users || []);
      }
    } finally {
      setLoadingUsers(false);
    }
  }

  useEffect(() => {
    fetchUsers();
  }, []);

  function openAddUser() {
    setEditingUser(null);
    setFormUsername("");
    setFormDisplayName("");
    setFormPassword("");
    setFormRole("user");
    setFormActive(true);
    setError("");
    setShowUserForm(true);
  }

  function openEditUser(user: NasPublicUser) {
    setEditingUser(user);
    setFormUsername(user.username);
    setFormDisplayName(user.displayName);
    setFormPassword("");
    setFormRole(user.role);
    setFormActive(user.active);
    setError("");
    setShowUserForm(true);
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    setSavingUser(true);
    setError("");
    setMessage("");

    try {
      const url = editingUser
        ? `/api/nas/users/${editingUser.id}`
        : "/api/nas/users";
      const method = editingUser ? "PATCH" : "POST";

      const payload: Record<string, unknown> = {
        username: formUsername.trim(),
        displayName: formDisplayName.trim(),
        role: formRole,
        active: formActive,
      };
      if (formPassword) {
        payload.password = formPassword;
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "บันทึกไม่สำเร็จ");
        return;
      }

      setShowUserForm(false);
      setMessage(
        editingUser ? "แก้ไขข้อมูลผู้ใช้งานเรียบร้อยแล้ว" : "เพิ่มผู้ใช้งานใหม่เรียบร้อยแล้ว"
      );
      fetchUsers();
    } catch {
      setError("เกิดข้อผิดพลาดในการเชื่อมต่อ");
    } finally {
      setSavingUser(false);
    }
  }

  async function handleDeleteUser(user: NasPublicUser) {
    if (!confirm(`ต้องการลบผู้ใช้งาน "${user.username}" ใช่หรือไม่?`)) return;
    setError("");
    setMessage("");
    const res = await fetch(`/api/nas/users/${user.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "ลบผู้ใช้งานไม่สำเร็จ");
      return;
    }
    setMessage(`ลบผู้ใช้งาน "${user.username}" เรียบร้อยแล้ว`);
    fetchUsers();
  }

  async function handleResolveDeleteRequest(
    reqItem: DeleteRequestItem,
    action: "approve" | "reject"
  ) {
    const label = action === "approve" ? "อนุมัติและลบไฟล์จริง" : "ปฏิเสธคำขอ";
    if (!confirm(`ยืนยันการ${label} สำหรับไฟล์ "${reqItem.fileName}"?`)) return;

    setError("");
    setMessage("");
    const res = await fetch(`/api/nas/delete-requests/${reqItem.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "ดำเนินการไม่สำเร็จ");
      return;
    }

    setMessage(
      action === "approve"
        ? `ลบไฟล์ "${reqItem.fileName}" เรียบร้อยแล้ว`
        : `ปฏิเสธคำขอลบไฟล์ "${reqItem.fileName}" แล้ว`
    );
    onRefreshAll();
  }

  const pendingRequests = deleteRequests.filter((r) => r.status === "pending");

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}
      {message && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
          {message}
        </div>
      )}

      {/* Pending Delete Requests Section */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <Trash2 className="w-5 h-5 text-amber-600" />
            <span>คำขอแจ้งลบไฟล์ที่รออนุมัติ ({pendingRequests.length})</span>
          </div>
        </div>

        {pendingRequests.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-sm">
            ไม่มีคำขอแจ้งลบไฟล์ที่รอดำเนินการ
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/60"
              >
                <div className="space-y-1">
                  <div className="font-medium text-slate-800">{req.fileName}</div>
                  <div className="text-xs text-slate-400 break-all">
                    ตำแหน่ง: {req.filePath}
                  </div>
                  <div className="text-sm text-slate-600">
                    <span className="font-medium text-slate-700">ผู้แจ้ง:</span>{" "}
                    {req.requesterName} •{" "}
                    <span className="font-medium text-slate-700">เหตุผล:</span>{" "}
                    {req.reason}
                  </div>
                  <div className="text-xs text-slate-400">
                    แจ้งเมื่อ: {new Date(req.createdAt).toLocaleString("th-TH")}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleResolveDeleteRequest(req, "approve")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-medium hover:bg-red-700 transition"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>อนุมัติลบไฟล์</span>
                  </button>
                  <button
                    onClick={() => handleResolveDeleteRequest(req, "reject")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-medium hover:bg-slate-200 transition"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>ปฏิเสธ</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* User Management Section */}
      <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <Users className="w-5 h-5 text-sky-600" />
            <span>จัดการชื่อผู้ใช้งาน (User Management)</span>
          </div>
          <button
            onClick={openAddUser}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-medium hover:bg-sky-700 transition"
          >
            <UserPlus className="w-4 h-4" />
            <span>เพิ่มผู้ใช้งาน</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-100">
              <tr>
                <th className="px-5 py-3">Username</th>
                <th className="px-5 py-3">ชื่อ-นามสกุล</th>
                <th className="px-5 py-3">สิทธิ์</th>
                <th className="px-5 py-3">สถานะ</th>
                <th className="px-5 py-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingUsers ? (
                <tr>
                  <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                    กำลังโหลดรายชื่อผู้ใช้งาน...
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-medium text-slate-800">
                      {u.username}
                      {u.id === currentUser.id && (
                        <span className="ml-2 text-[11px] px-2 py-0.5 rounded-full bg-sky-100 text-sky-700">
                          คุณ
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{u.displayName}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          u.role === "admin"
                            ? "bg-purple-100 text-purple-700"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {u.role === "admin" && <Shield className="w-3 h-3" />}
                        {u.role === "admin" ? "Admin" : "User"}
                      </span>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          u.active
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {u.active ? "ใช้งานอยู่" : "ปิดใช้งาน"}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right space-x-1">
                      <button
                        onClick={() => openEditUser(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-sky-700 hover:bg-sky-50 transition"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>แก้ไข</span>
                      </button>
                      {u.id !== currentUser.id && (
                        <button
                          onClick={() => handleDeleteUser(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium text-red-600 hover:bg-red-50 transition"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>ลบ</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add/Edit User Modal */}
      {showUserForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 font-semibold text-slate-800 flex items-center gap-2">
              <Plus className="w-5 h-5 text-sky-600" />
              <span>{editingUser ? "แก้ไขผู้ใช้งาน" : "เพิ่มผู้ใช้งานใหม่"}</span>
            </div>
            <form onSubmit={handleSaveUser} className="p-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  Username
                </label>
                <input
                  type="text"
                  value={formUsername}
                  onChange={(e) => setFormUsername(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  ชื่อ-นามสกุล (Display Name)
                </label>
                <input
                  type="text"
                  value={formDisplayName}
                  onChange={(e) => setFormDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  รหัสผ่าน{" "}
                  {editingUser && (
                    <span className="text-xs text-slate-400 font-normal">
                      (เว้นว่างหากไม่ต้องการเปลี่ยน)
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  value={formPassword}
                  onChange={(e) => setFormPassword(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  required={!editingUser}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    สิทธิ์ (Role)
                  </label>
                  <select
                    value={formRole}
                    onChange={(e) =>
                      setFormRole(e.target.value === "admin" ? "admin" : "user")
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="user">User (ทั่วไป)</option>
                    <option value="admin">Admin (ผู้ดูแล)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">
                    สถานะ
                  </label>
                  <select
                    value={formActive ? "active" : "inactive"}
                    onChange={(e) => setFormActive(e.target.value === "active")}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="active">ใช้งานอยู่</option>
                    <option value="inactive">ปิดใช้งาน</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUserForm(false)}
                  className="px-4 py-2 rounded-xl text-sm text-slate-600 hover:bg-slate-100"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingUser}
                  className="px-4 py-2 rounded-xl text-sm font-medium bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  {savingUser ? "กำลังบันทึก..." : "บันทึก"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
