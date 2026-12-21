"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronRight,
  Download,
  Edit3,
  File as FileIcon,
  Folder,
  FolderPlus,
  HardDrive,
  Home,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  UploadCloud,
} from "lucide-react";
import {
  DeleteRequestItem,
  NasEntry,
  NasPublicUser,
} from "@/components/nas/types";
import { DeleteRequestModal } from "@/components/nas/DeleteRequestModal";
import { LoginModal } from "@/components/nas/LoginModal";
import { AdminPanel } from "@/components/nas/AdminPanel";

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

export default function NasPortalPage() {
  const [activeTab, setActiveTab] = useState<"files" | "requests" | "admin">(
    "files"
  );
  const [nasIp, setNasIp] = useState("10.34.20.4");
  const [currentPath, setCurrentPath] = useState("");
  const [entries, setEntries] = useState<NasEntry[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  const [currentUser, setCurrentUser] = useState<NasPublicUser | null>(null);
  const [showLoginModal, setShowLoginModal] = useState(false);

  const [deleteRequests, setDeleteRequests] = useState<DeleteRequestItem[]>([]);
  const [requestTargetFile, setRequestTargetFile] = useState<NasEntry | null>(
    null
  );

  // Drag & Drop upload state
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Toast notification
  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  }, []);

  const fetchMe = useCallback(async () => {
    try {
      const res = await fetch("/api/nas/auth/me");
      const data = await res.json();
      setCurrentUser(data.user || null);
    } catch {
      setCurrentUser(null);
    }
  }, []);

  const fetchFiles = useCallback(
    async (targetPath = currentPath) => {
      setLoadingFiles(true);
      try {
        const res = await fetch(
          `/api/nas/files?path=${encodeURIComponent(targetPath)}`
        );
        const data = await res.json();
        if (res.ok) {
          setEntries(data.entries || []);
          if (data.nasIp) setNasIp(data.nasIp);
        } else {
          showToast("error", data.error || "ไม่สามารถโหลดรายการไฟล์ได้");
        }
      } catch {
        showToast("error", "เกิดข้อผิดพลาดในการโหลดรายการไฟล์");
      } finally {
        setLoadingFiles(false);
      }
    },
    [currentPath, showToast]
  );

  const fetchDeleteRequests = useCallback(async () => {
    try {
      const res = await fetch("/api/nas/delete-requests");
      const data = await res.json();
      if (res.ok) {
        setDeleteRequests(data.requests || []);
      }
    } catch {
      // ignore
    }
  }, []);

  const refreshAll = useCallback(() => {
    fetchFiles(currentPath);
    fetchDeleteRequests();
  }, [currentPath, fetchFiles, fetchDeleteRequests]);

  useEffect(() => {
    fetchMe();
    fetchDeleteRequests();
  }, [fetchMe, fetchDeleteRequests]);

  useEffect(() => {
    fetchFiles(currentPath);
  }, [currentPath, fetchFiles]);

  async function handleUploadFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("path", currentPath);
      for (const f of files) {
        formData.append("files", f);
      }

      const res = await fetch("/api/nas/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("error", data.error || "อัปโหลดไฟล์ไม่สำเร็จ");
        return;
      }

      showToast(
        "success",
        `อัปโหลดสำเร็จ ${data.uploaded?.length || files.length} ไฟล์`
      );
      refreshAll();
    } catch {
      showToast("error", "เกิดข้อผิดพลาดในการอัปโหลดไฟล์");
    } finally {
      setUploading(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/nas/auth/logout", { method: "POST" });
    setCurrentUser(null);
    if (activeTab === "admin") setActiveTab("files");
    showToast("success", "ออกจากระบบแล้ว");
  }

  async function handleCreateFolder() {
    const name = prompt("ระบุชื่อโฟลเดอร์ใหม่:");
    if (!name || !name.trim()) return;
    const res = await fetch("/api/nas/folders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ parentPath: currentPath, name: name.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast("error", data.error || "สร้างโฟลเดอร์ไม่สำเร็จ");
      return;
    }
    showToast("success", `สร้างโฟลเดอร์ "${name.trim()}" เรียบร้อยแล้ว`);
    refreshAll();
  }

  async function handleAdminDelete(entry: NasEntry) {
    if (
      !confirm(
        `[Admin] ยืนยันการลบ "${entry.name}" ถาวร? (ไม่สามารถกู้คืนได้)`
      )
    )
      return;
    const res = await fetch("/api/nas/files", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: entry.path }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast("error", data.error || "ลบไม่สำเร็จ");
      return;
    }
    showToast("success", `ลบ "${entry.name}" เรียบร้อยแล้ว`);
    refreshAll();
  }

  async function handleAdminRename(entry: NasEntry) {
    const newName = prompt("ระบุชื่อใหม่:", entry.name);
    if (!newName || !newName.trim() || newName.trim() === entry.name) return;
    const res = await fetch("/api/nas/files", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: entry.path, newName: newName.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast("error", data.error || "เปลี่ยนชื่อไม่สำเร็จ");
      return;
    }
    showToast("success", `เปลี่ยนชื่อเป็น "${newName.trim()}" แล้ว`);
    refreshAll();
  }

  const isAdmin = currentUser?.role === "admin";
  const breadcrumbs = currentPath ? currentPath.split("/") : [];
  const filteredEntries = entries.filter((e) =>
    e.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );
  const pendingCount = deleteRequests.filter(
    (r) => r.status === "pending"
  ).length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Top Navbar */}
      <header className="bg-slate-900 text-white shadow-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-sky-500/20 text-sky-400">
              <HardDrive className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-bold text-base sm:text-lg leading-tight">
                NAS Web Portal
              </h1>
              <p className="text-xs text-slate-400">
                เซิร์ฟเวอร์ภายใน: {nasIp}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {currentUser ? (
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 text-xs font-medium text-slate-200">
                  <Shield className="w-3.5 h-3.5 text-sky-400" />
                  {currentUser.displayName} ({currentUser.role})
                </span>
                <button
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-red-600/90 text-xs font-medium transition"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="hidden sm:inline">ออกจากระบบ</span>
                </button>
              </div>
            ) : (
              <button
                onClick={() => setShowLoginModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs sm:text-sm font-medium transition"
              >
                <Lock className="w-4 h-4" />
                <span>เข้าสู่ระบบหลังบ้าน</span>
              </button>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-slate-800/80 border-t border-slate-700/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto">
            <button
              onClick={() => setActiveTab("files")}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition whitespace-nowrap ${
                activeTab === "files"
                  ? "border-sky-400 text-white"
                  : "border-transparent text-slate-300 hover:text-white"
              }`}
            >
              ไฟล์และโฟลเดอร์
            </button>
            <button
              onClick={() => setActiveTab("requests")}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition whitespace-nowrap flex items-center gap-2 ${
                activeTab === "requests"
                  ? "border-amber-400 text-white"
                  : "border-transparent text-slate-300 hover:text-white"
              }`}
            >
              <span>รายการแจ้งลบไฟล์</span>
              {pendingCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs bg-amber-500 text-slate-950 font-bold">
                  {pendingCount}
                </span>
              )}
            </button>
            {isAdmin && (
              <button
                onClick={() => setActiveTab("admin")}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 transition whitespace-nowrap flex items-center gap-1.5 ${
                  activeTab === "admin"
                    ? "border-purple-400 text-white"
                    : "border-transparent text-slate-300 hover:text-white"
                }`}
              >
                <Shield className="w-4 h-4 text-purple-400" />
                <span>ระบบหลังบ้าน (Admin)</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50">
          <div
            className={`px-4 py-3 rounded-xl shadow-lg text-sm font-medium text-white ${
              toast.type === "success" ? "bg-emerald-600" : "bg-red-600"
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {activeTab === "files" && (
          <>
            {/* Drag & Drop Upload Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (e.dataTransfer.files?.length) {
                  handleUploadFiles(e.dataTransfer.files);
                }
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition ${
                isDragging
                  ? "border-sky-500 bg-sky-50"
                  : "border-slate-300 bg-white hover:border-sky-400 hover:bg-slate-50/70"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    handleUploadFiles(e.target.files);
                    e.target.value = "";
                  }
                }}
              />
              <div className="flex flex-col items-center gap-2">
                <div className="p-3 rounded-full bg-sky-100 text-sky-600">
                  <UploadCloud className="w-7 h-7" />
                </div>
                <p className="font-semibold text-slate-800">
                  {uploading
                    ? "กำลังอัปโหลดไฟล์เข้าสู่ NAS..."
                    : "ลากไฟล์มาวางที่นี่ (Drag & Drop) หรือคลิกเพื่อเลือกไฟล์"}
                </p>
                <p className="text-xs text-slate-500">
                  อัปโหลดไปยังโฟลเดอร์:{" "}
                  <span className="font-medium text-slate-700">
                    /{currentPath || "หน้าหลัก"}
                  </span>{" "}
                  (ระบบป้องกันการเขียนทับไฟล์เดิมอัตโนมัติ)
                </p>
              </div>
            </div>

            {/* Explorer Card */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              {/* Toolbar: Breadcrumbs + Search + Actions */}
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/60">
                <div className="flex items-center flex-wrap gap-1 text-sm">
                  <button
                    onClick={() => setCurrentPath("")}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-200/70 font-medium text-slate-700"
                  >
                    <Home className="w-4 h-4 text-sky-600" />
                    <span>หน้าหลัก</span>
                  </button>
                  {breadcrumbs.map((seg, idx) => {
                    const segPath = breadcrumbs.slice(0, idx + 1).join("/");
                    return (
                      <div key={segPath} className="flex items-center gap-1">
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                        <button
                          onClick={() => setCurrentPath(segPath)}
                          className="px-2 py-1 rounded-lg hover:bg-slate-200/70 font-medium text-slate-700"
                        >
                          {seg}
                        </button>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-56">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="ค้นหาไฟล์หรือโฟลเดอร์..."
                      className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                  {isAdmin && (
                    <button
                      onClick={handleCreateFolder}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-medium hover:bg-sky-700 transition shrink-0"
                    >
                      <FolderPlus className="w-4 h-4" />
                      <span className="hidden sm:inline">สร้างโฟลเดอร์</span>
                    </button>
                  )}
                  <button
                    onClick={refreshAll}
                    title="รีเฟรช"
                    className="p-2 rounded-xl border border-slate-300 text-slate-600 hover:bg-slate-100 transition"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* File Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-100">
                    <tr>
                      <th className="px-5 py-3">ชื่อไฟล์ / โฟลเดอร์</th>
                      <th className="px-5 py-3">ขนาด</th>
                      <th className="px-5 py-3 hidden sm:table-cell">
                        แก้ไขล่าสุด
                      </th>
                      <th className="px-5 py-3 text-right">การจัดการ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingFiles ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-5 py-10 text-center text-slate-400"
                        >
                          กำลังโหลดข้อมูลจาก NAS...
                        </td>
                      </tr>
                    ) : filteredEntries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-5 py-10 text-center text-slate-400"
                        >
                          ไม่พบไฟล์หรือโฟลเดอร์ในตำแหน่งนี้
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map((entry) => (
                        <tr
                          key={entry.path}
                          className="hover:bg-slate-50/80 transition"
                        >
                          <td className="px-5 py-3.5">
                            {entry.isDirectory ? (
                              <button
                                onClick={() => setCurrentPath(entry.path)}
                                className="flex items-center gap-2.5 font-medium text-slate-800 hover:text-sky-600 text-left"
                              >
                                <Folder className="w-5 h-5 text-amber-500 fill-amber-100 shrink-0" />
                                <span>{entry.name}</span>
                              </button>
                            ) : (
                              <div className="flex items-center gap-2.5 flex-wrap">
                                <FileIcon className="w-5 h-5 text-sky-600 shrink-0" />
                                <span className="font-medium text-slate-800 break-all">
                                  {entry.name}
                                </span>
                                {entry.pendingDeleteCount > 0 && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-amber-100 text-amber-800">
                                    <AlertTriangle className="w-3 h-3" />
                                    รอพิจารณาลบ ({entry.pendingDeleteCount})
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-slate-500 whitespace-nowrap">
                            {entry.isDirectory ? "-" : formatBytes(entry.size)}
                          </td>
                          <td className="px-5 py-3.5 text-slate-500 whitespace-nowrap hidden sm:table-cell">
                            {new Date(entry.modifiedAt).toLocaleString("th-TH")}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1.5">
                            {!entry.isDirectory && (
                              <>
                                <a
                                  href={`/api/nas/download?path=${encodeURIComponent(
                                    entry.path
                                  )}`}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-50 text-sky-700 hover:bg-sky-100 text-xs font-medium transition"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>ดาวน์โหลด</span>
                                </a>
                                <button
                                  onClick={() => setRequestTargetFile(entry)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 text-amber-700 hover:bg-amber-100 text-xs font-medium transition"
                                >
                                  <AlertTriangle className="w-3.5 h-3.5" />
                                  <span>แจ้งลบไฟล์</span>
                                </button>
                              </>
                            )}
                            {isAdmin && (
                              <>
                                <button
                                  onClick={() => handleAdminRename(entry)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-medium transition"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  <span>เปลี่ยนชื่อ</span>
                                </button>
                                <button
                                  onClick={() => handleAdminDelete(entry)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 text-red-700 hover:bg-red-100 text-xs font-medium transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>ลบ (Admin)</span>
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {activeTab === "requests" && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
                <span>
                  รายการแจ้งลบไฟล์ทั้งหมด ({deleteRequests.length})
                </span>
              </div>
              <button
                onClick={fetchDeleteRequests}
                className="p-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-600 transition"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            </div>

            {deleteRequests.length === 0 ? (
              <div className="p-10 text-center text-slate-400 text-sm">
                ยังไม่มีการแจ้งลบไฟล์จากผู้ใช้งาน
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase border-b border-slate-100">
                    <tr>
                      <th className="px-5 py-3">ชื่อไฟล์ / ตำแหน่ง</th>
                      <th className="px-5 py-3">ผู้แจ้ง</th>
                      <th className="px-5 py-3">เหตุผล</th>
                      <th className="px-5 py-3">วันเวลาที่แจ้ง</th>
                      <th className="px-5 py-3">สถานะ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {deleteRequests.map((req) => (
                      <tr key={req.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3.5">
                          <div className="font-medium text-slate-800">
                            {req.fileName}
                          </div>
                          <div className="text-xs text-slate-400 break-all">
                            {req.filePath}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 font-medium text-slate-700">
                          {req.requesterName}
                        </td>
                        <td className="px-5 py-3.5 text-slate-600 max-w-xs">
                          {req.reason}
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                          {new Date(req.createdAt).toLocaleString("th-TH")}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {req.status === "pending" && (
                            <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-800">
                              รอดำเนินการ
                            </span>
                          )}
                          {req.status === "approved" && (
                            <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">
                              อนุมัติลบแล้ว
                            </span>
                          )}
                          {req.status === "rejected" && (
                            <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-200 text-slate-700">
                              ปฏิเสธคำขอ
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === "admin" && isAdmin && currentUser && (
          <AdminPanel
            currentUser={currentUser}
            deleteRequests={deleteRequests}
            onRefreshAll={refreshAll}
          />
        )}
      </main>

      {/* Modals */}
      {requestTargetFile && (
        <DeleteRequestModal
          file={requestTargetFile}
          defaultRequesterName={currentUser?.displayName || ""}
          onClose={() => setRequestTargetFile(null)}
          onSubmitted={() => {
            setRequestTargetFile(null);
            showToast(
              "success",
              "ส่งคำขอแจ้งลบไฟล์เรียบร้อยแล้ว ระบบได้บันทึกและแสดงผลในรายการแจ้งลบ"
            );
            refreshAll();
          }}
        />
      )}

      {showLoginModal && (
        <LoginModal
          onClose={() => setShowLoginModal(false)}
          onSuccess={(user) => {
            setCurrentUser(user);
            setShowLoginModal(false);
            if (user.role === "admin") {
              setActiveTab("admin");
            }
            showToast("success", `ยินดีต้อนรับ ${user.displayName}`);
          }}
        />
      )}
    </div>
  );
}
