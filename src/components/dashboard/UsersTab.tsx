"use client";

import { useEffect, useMemo, useState } from "react";
import {
  UserPlus,
  Pencil,
  Loader2,
  ShieldCheck,
  ShieldBan,
  Search,
  X,
} from "lucide-react";
import { supabase, UserRow, LookupRow } from "@/lib/supabase";
import {
  swalLoading,
  swalClose,
  swalSuccess,
  swalError,
  swalConfirm,
  swalToast,
} from "@/lib/swal";

export function UsersTab() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [frontNames, setFrontNames] = useState<LookupRow[]>([]);
  const [positions, setPositions] = useState<LookupRow[]>([]);
  const [lpositions, setLpositions] = useState<LookupRow[]>([]);
  const [parts, setParts] = useState<LookupRow[]>([]);
  const [authLevels, setAuthLevels] = useState<LookupRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "1" | "0">("all");
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [editingUser, setEditingUser] = useState<Partial<UserRow> | null>(null);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [uRes, fnRes, posRes, lposRes, prtRes, alRes] = await Promise.all([
        supabase.from("_user").select("*").order("id", { ascending: true }),
        supabase.from("_front_name").select("*"),
        supabase.from("_position").select("*"),
        supabase.from("_lposition").select("*"),
        supabase.from("_part").select("*"),
        supabase.from("_authentication_level").select("*"),
      ]);
      setUsers((uRes.data as UserRow[]) || []);
      setFrontNames((fnRes.data as LookupRow[]) || []);
      setPositions((posRes.data as LookupRow[]) || []);
      setLpositions((lposRes.data as LookupRow[]) || []);
      setParts((prtRes.data as LookupRow[]) || []);
      setAuthLevels((alRes.data as LookupRow[]) || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const lookup = (list: LookupRow[], id: string | null | undefined, field: keyof LookupRow) => {
    const found = list.find((item) => String(item.id) === String(id));
    return found ? String(found[field] || "") : "-";
  };

  const handleToggleStatus = async (u: UserRow) => {
    const currentlyAllowed = String(u._status ?? "1") !== "0";
    const nextStatus = currentlyAllowed ? "0" : "1";

    const ok = await swalConfirm({
      title: currentlyAllowed ? "ยืนยันการระงับผู้ใช้งาน?" : "ยืนยันการอนุญาตผู้ใช้งาน?",
      text: `${u._fname} ${u._lname} (${u._user})`,
      confirmText: currentlyAllowed ? "ไม่อนุญาต (ระงับ)" : "อนุญาตใช้งาน",
      danger: currentlyAllowed,
    });
    if (!ok) return;

    setTogglingId(u.id);
    swalLoading("กำลังอัปเดตสิทธิ์การใช้งาน...", "กรุณารอสักครู่");
    try {
      const { error } = await supabase
        .from("_user")
        .update({ _status: nextStatus })
        .eq("id", u.id);

      if (error) {
        swalError("เปลี่ยนสถานะการใช้งานไม่สำเร็จ", error.message);
        return;
      }

      setUsers((prev) =>
        prev.map((row) => (row.id === u.id ? { ...row, _status: nextStatus } : row))
      );
      swalClose();
      swalToast(
        "success",
        currentlyAllowed ? "ระงับการใช้งานผู้ใช้นี้แล้ว" : "อนุญาตการใช้งานผู้ใช้นี้แล้ว"
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    swalLoading("กำลังบันทึกข้อมูลผู้ใช้งาน...", "กรุณารอสักครู่");
    try {
      const payload = {
        _user: editingUser._user?.trim() || "",
        _pass: editingUser._pass || "",
        _front_name: editingUser._front_name || "1",
        _fname: editingUser._fname?.trim() || "",
        _lname: editingUser._lname?.trim() || "",
        _position: editingUser._position || "1",
        _lposition: editingUser._lposition || "1",
        _part: editingUser._part || null,
        _authentication_level: editingUser._authentication_level || "2",
        _status: editingUser._status ?? "1",
      };

      const { error } = editingUser.id
        ? await supabase.from("_user").update(payload).eq("id", editingUser.id)
        : await supabase.from("_user").insert(payload);

      if (error) {
        swalError("บันทึกผู้ใช้งานไม่สำเร็จ", error.message);
        return;
      }
      setEditingUser(null);
      await loadData();
      swalSuccess("บันทึกข้อมูลผู้ใช้งานเรียบร้อยแล้ว");
    } finally {
      setSaving(false);
    }
  };

  const allowedCount = useMemo(
    () => users.filter((u) => String(u._status ?? "1") !== "0").length,
    [users]
  );
  const blockedCount = users.length - allowedCount;

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      const isAllowed = String(u._status ?? "1") !== "0";
      if (statusFilter === "1" && !isAllowed) return false;
      if (statusFilter === "0" && isAllowed) return false;
      if (!q) return true;
      const partName = lookup(parts, u._part, "_part").toLowerCase();
      return (
        (u._user || "").toLowerCase().includes(q) ||
        (u._fname || "").toLowerCase().includes(q) ||
        (u._lname || "").toLowerCase().includes(q) ||
        partName.includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [users, parts, searchTerm, statusFilter]);

  if (loading) {
    return (
      <div className="p-12 text-center text-gdms-muted flex items-center justify-center gap-2">
        <Loader2 className="w-5 h-5 animate-spin text-gdms-navy800" /> กำลังโหลดรายชื่อผู้ใช้งาน...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* GDMS Header Card */}
      <div className="bg-white rounded-xl border border-gdms-line shadow-sm overflow-hidden">
        <div className="bg-gdms-navy800 text-white px-5 py-4 border-b-2 border-gdms-gold flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold tracking-wide">
              จัดการผู้ใช้งานในระบบ ({users.length} คน)
            </h2>
            <p className="text-xs text-gdms-goldSoft">
              อนุญาตใช้งาน {allowedCount} คน • ไม่อนุญาต/ระงับ {blockedCount} คน
            </p>
          </div>
          <button
            onClick={() =>
              setEditingUser({
                _user: "",
                _pass: "",
                _front_name: String(frontNames[0]?.id || "1"),
                _fname: "",
                _lname: "",
                _position: String(positions[0]?.id || "1"),
                _lposition: String(lpositions[0]?.id || "1"),
                _part: String(parts[0]?.id || ""),
                _authentication_level: "2",
                _status: "1",
              })
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-gdms-gold hover:bg-[#a38232] text-white rounded-lg text-sm font-semibold transition shadow-xs self-start sm:self-center"
          >
            <UserPlus className="w-4 h-4" /> เพิ่มผู้ใช้งาน
          </button>
        </div>

        {/* Search & Filter Bar */}
        <div className="p-3.5 bg-gdms-navy50 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-gdms-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="ค้นหาด้วย Username, ชื่อ-นามสกุล, หรือฝ่าย..."
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-gdms-line bg-white text-sm focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
            />
          </div>
          <div className="inline-flex rounded-lg border border-gdms-line bg-white p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`px-3 py-1.5 rounded-md transition ${
                statusFilter === "all"
                  ? "bg-gdms-navy800 text-white"
                  : "text-gdms-muted hover:text-gdms-navy800"
              }`}
            >
              ทั้งหมด ({users.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("1")}
              className={`px-3 py-1.5 rounded-md transition ${
                statusFilter === "1"
                  ? "bg-emerald-700 text-white"
                  : "text-gdms-muted hover:text-emerald-700"
              }`}
            >
              อนุญาต ({allowedCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("0")}
              className={`px-3 py-1.5 rounded-md transition ${
                statusFilter === "0"
                  ? "bg-gdms-danger text-white"
                  : "text-gdms-muted hover:text-gdms-danger"
              }`}
            >
              ไม่อนุญาต ({blockedCount})
            </button>
          </div>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-xl border border-gdms-line shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-gdms-navy50 text-gdms-navy800 font-semibold border-b border-gdms-line">
              <tr>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">ชื่อ-นามสกุล</th>
                <th className="px-4 py-3">ตำแหน่ง</th>
                <th className="px-4 py-3">ฝ่าย/กลุ่มงาน</th>
                <th className="px-4 py-3">สิทธิ์</th>
                <th className="px-4 py-3">สถานะการใช้งาน</th>
                <th className="px-4 py-3 text-right">จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gdms-line/60">
              {filteredUsers.map((u) => {
                const isAllowed = String(u._status ?? "1") !== "0";
                const isToggling = togglingId === u.id;
                return (
                  <tr
                    key={u.id}
                    className={`transition ${
                      isAllowed ? "hover:bg-gdms-navy50/50" : "bg-rose-50/40 hover:bg-rose-50/70"
                    }`}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-gdms-navy800 font-semibold">
                      {u._user}
                    </td>
                    <td className="px-4 py-3 font-medium text-gdms-ink">
                      {lookup(frontNames, u._front_name, "_front_name")}
                      {u._fname} {u._lname}
                    </td>
                    <td className="px-4 py-3 text-gdms-muted">
                      {lookup(positions, u._position, "_position")}{" "}
                      {lookup(lpositions, u._lposition, "_lposition")}
                    </td>
                    <td className="px-4 py-3 text-gdms-muted">
                      {lookup(parts, u._part, "_part")}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          String(u._authentication_level) === "1"
                            ? "bg-gdms-navy100 text-gdms-navy800 border border-gdms-gold/50"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {lookup(authLevels, u._authentication_level, "_authentication_level")}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {isAllowed ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                          <ShieldCheck className="w-3.5 h-3.5" />
                          อนุญาตใช้งาน
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-100 text-gdms-danger">
                          <ShieldBan className="w-3.5 h-3.5" />
                          ไม่อนุญาต (ระงับ)
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(u)}
                        disabled={isToggling}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition disabled:opacity-50 ${
                          isAllowed
                            ? "bg-rose-50 hover:bg-gdms-danger text-gdms-danger hover:text-white border border-rose-200"
                            : "bg-emerald-600 hover:bg-emerald-700 text-white"
                        }`}
                        title={
                          isAllowed
                            ? "คลิกเพื่อไม่อนุญาต/ระงับการใช้งาน"
                            : "คลิกเพื่ออนุญาตให้เข้าใช้งานระบบ"
                        }
                      >
                        {isToggling ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : isAllowed ? (
                          <ShieldBan className="w-3.5 h-3.5" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        )}
                        {isAllowed ? "ไม่อนุญาต" : "อนุญาต"}
                      </button>

                      <button
                        type="button"
                        onClick={() => setEditingUser(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-gdms-navy50 hover:bg-gdms-navy100 text-gdms-navy800 border border-gdms-line rounded-lg text-xs font-semibold transition"
                      >
                        <Pencil className="w-3.5 h-3.5" /> แก้ไข
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit User Modal (GDMS Style) */}
      {editingUser && (
        <div className="fixed inset-0 bg-gdms-navy900/65 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-xl w-full shadow-2xl overflow-hidden border border-gdms-gold/50">
            <div className="bg-gdms-navy800 text-white px-6 py-4 border-b-2 border-gdms-gold flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editingUser.id ? "แก้ไขข้อมูลผู้ใช้งาน" : "เพิ่มผู้ใช้งานใหม่"}
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 rounded-lg hover:bg-gdms-navy700 text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-6 space-y-3.5 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    Username *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingUser._user || ""}
                    onChange={(e) => setEditingUser({ ...editingUser, _user: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    Password *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingUser._pass || ""}
                    onChange={(e) => setEditingUser({ ...editingUser, _pass: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    คำนำหน้า
                  </label>
                  <select
                    value={editingUser._front_name || "1"}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, _front_name: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white"
                  >
                    {frontNames.map((f) => (
                      <option key={f.id} value={String(f.id)}>
                        {f._front_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    ชื่อ *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingUser._fname || ""}
                    onChange={(e) => setEditingUser({ ...editingUser, _fname: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    นามสกุล *
                  </label>
                  <input
                    type="text"
                    required
                    value={editingUser._lname || ""}
                    onChange={(e) => setEditingUser({ ...editingUser, _lname: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line focus:outline-none focus:ring-2 focus:ring-gdms-navy600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    ตำแหน่ง
                  </label>
                  <select
                    value={editingUser._position || "1"}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, _position: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white"
                  >
                    {positions.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p._position}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    ระดับ
                  </label>
                  <select
                    value={editingUser._lposition || "1"}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, _lposition: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white"
                  >
                    {lpositions.map((lp) => (
                      <option key={lp.id} value={String(lp.id)}>
                        {lp._lposition}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    ฝ่าย
                  </label>
                  <select
                    value={editingUser._part || ""}
                    onChange={(e) => setEditingUser({ ...editingUser, _part: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white"
                  >
                    <option value="">-- เลือก --</option>
                    {parts.map((pt) => (
                      <option key={pt.id} value={String(pt.id)}>
                        {pt._part}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gdms-navy800 mb-1">
                    สิทธิ์
                  </label>
                  <select
                    value={editingUser._authentication_level || "2"}
                    onChange={(e) =>
                      setEditingUser({ ...editingUser, _authentication_level: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-gdms-line bg-white"
                  >
                    {authLevels.map((al) => (
                      <option key={al.id} value={String(al.id)}>
                        {al._authentication_level}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Access Permission Toggle inside Modal */}
              <div className="p-3 bg-gdms-navy50 rounded-lg border border-gdms-line">
                <label className="block text-xs font-semibold text-gdms-navy800 mb-1.5">
                  การอนุญาตใช้งานระบบ
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingUser({ ...editingUser, _status: "1" })}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border-2 text-xs font-semibold transition ${
                      String(editingUser._status ?? "1") !== "0"
                        ? "border-emerald-600 bg-emerald-50 text-emerald-800"
                        : "border-gdms-line bg-white text-gdms-muted"
                    }`}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    อนุญาตใช้งานระบบ
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingUser({ ...editingUser, _status: "0" })}
                    className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border-2 text-xs font-semibold transition ${
                      String(editingUser._status ?? "1") === "0"
                        ? "border-gdms-danger bg-rose-50 text-gdms-danger"
                        : "border-gdms-line bg-white text-gdms-muted"
                    }`}
                  >
                    <ShieldBan className="w-4 h-4" />
                    ไม่อนุญาต (ระงับการใช้งาน)
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-gdms-line">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-gdms-ink font-medium"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-gdms-navy800 hover:bg-gdms-navy900 text-white font-semibold disabled:opacity-60 border-b-2 border-gdms-gold"
                >
                  {saving ? "กำลังบันทึก..." : "บันทึก"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
