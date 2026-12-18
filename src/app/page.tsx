"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Swal from "sweetalert2";
import {
  LogIn,
  Award,
  ChevronLeft,
  ChevronRight,
  FileDown,
  ShieldCheck,
  UserPlus,
  BookOpen,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { supabase, resolveAssetUrl, CertTemplateRow } from "@/lib/supabase";
import { swalLoading, swalClose, swalError, swalWarning, swalToast } from "@/lib/swal";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [templates, setTemplates] = useState<CertTemplateRow[]>([]);
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    const existing = sessionStorage.getItem("ecert_user");
    if (existing) {
      router.replace("/home");
      return;
    }

    supabase
      .from("_cert_template")
      .select("*")
      .eq("_use", "1")
      .order("id", { ascending: false })
      .limit(10)
      .then(({ data }) => {
        if (data && data.length > 0) {
          setTemplates(data as CertTemplateRow[]);
        }
      });
  }, [router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    if (!username.trim() || !password.trim()) {
      const msg = "กรุณากรอก Username และ Password ก่อนเข้าสู่ระบบ";
      setErrorMsg(msg);
      swalWarning("ข้อมูลไม่ครบถ้วน", msg);
      return;
    }

    setLoading(true);
    swalLoading("กำลังตรวจสอบการเข้าสู่ระบบ...", "กรุณารอสักครู่");
    try {
      const { data: user, error } = await supabase
        .from("_user")
        .select("*")
        .eq("_user", username.trim())
        .maybeSingle();

      if (error) {
        const msg = "เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล: " + error.message;
        setErrorMsg(msg);
        swalError("เชื่อมต่อฐานข้อมูลไม่สำเร็จ", error.message);
        return;
      }
      if (!user) {
        const msg = "ไม่พบชื่อผู้ใช้งานในระบบ";
        setErrorMsg(msg);
        swalError("เข้าสู่ระบบไม่สำเร็จ", msg);
        return;
      }
      if (user._pass !== password) {
        const msg = "รหัสผ่านไม่ถูกต้อง";
        setErrorMsg(msg);
        swalError("เข้าสู่ระบบไม่สำเร็จ", msg);
        return;
      }
      if (String(user._status ?? "1") === "0") {
        const msg = "บัญชีผู้ใช้งานนี้ถูกระงับหรือไม่ได้รับอนุญาตให้ใช้งานระบบ กรุณาติดต่อผู้ดูแลระบบ";
        setErrorMsg(msg);
        swalError("ไม่อนุญาตให้เข้าใช้งาน", msg);
        return;
      }

      sessionStorage.setItem("ecert_user", JSON.stringify(user));
      swalClose();
      swalToast("success", `ยินดีต้อนรับ ${user._fname} ${user._lname}`);
      router.push("/home");
    } finally {
      setLoading(false);
    }
  };

  const handleOpenManual = () => {
    const pdfUrl = "/manual/e-cert-user-manual.pdf?v=2";
    const docxUrl = "/manual/e-cert-user-manual.docx?v=2";

    Swal.fire({
      title: "",
      width: "min(96vw, 1020px)",
      padding: 0,
      showConfirmButton: false,
      showCloseButton: true,
      background: "#ffffff",
      customClass: {
        popup: "rounded-xl overflow-hidden border-2 border-[#b8963e] shadow-2xl",
        closeButton: "!text-white hover:!text-[#d8c38a] !top-3 !right-3",
      },
      html: `
        <div style="text-align:left; font-family: 'Sarabun', Tahoma, sans-serif;">
          <div style="background:#0b2a5b; color:#ffffff; padding:14px 48px 14px 20px; border-bottom:3px solid #b8963e; display:flex; align-items:center; gap:12px;">
            <img src="/logo.jpg" alt="logo" style="width:38px; height:38px; border-radius:9999px; background:#fff; padding:2px; object-fit:contain; border:1.5px solid #d8c38a;" />
            <div>
              <div style="font-size:17px; font-weight:700; line-height:1.25;">คู่มือการใช้งานระบบ e-Certificate (สำหรับผู้ใช้งานทั่วไป)</div>
              <div style="font-size:12px; color:#d8c38a;">กดปุ่ม &ldquo;เปิดแบบเต็มหน้าจอ&rdquo; ด้านล่างเพื่ออ่านเต็มจอหรือดาวน์โหลดเก็บไว้</div>
            </div>
          </div>

          <div style="background:#f3f6fb; padding:12px;">
            <iframe
              src="${pdfUrl}#view=FitH"
              title="คู่มือการใช้งานระบบ e-Certificate"
              style="width:100%; height:68vh; min-height:420px; border:1px solid #dbe2ec; border-radius:8px; background:#ffffff;"
            ></iframe>
          </div>

          <div style="padding:12px 18px; background:#ffffff; border-top:1px solid #dbe2ec; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px;">
            <div style="display:flex; flex-wrap:wrap; gap:8px;">
              <a
                href="${pdfUrl}"
                target="_blank"
                rel="noopener noreferrer"
                style="display:inline-flex; align-items:center; gap:6px; padding:9px 16px; border-radius:8px; background:#0b2a5b; color:#ffffff; font-size:13px; font-weight:600; text-decoration:none; border-bottom:2px solid #b8963e;"
              >
                ⛶ เปิดแบบเต็มหน้าจอ / ดาวน์โหลด PDF
              </a>
              <a
                href="${docxUrl}"
                download="e-cert-user-manual.docx"
                style="display:inline-flex; align-items:center; gap:6px; padding:9px 14px; border-radius:8px; background:#f3f6fb; color:#0b2a5b; font-size:13px; font-weight:600; text-decoration:none; border:1px solid #dbe2ec;"
              >
                📄 ดาวน์โหลดไฟล์ Word (.docx)
              </a>
            </div>
            <button
              type="button"
              onclick="window.dispatchEvent(new CustomEvent('ecert-close-swal'))"
              style="padding:8px 16px; border-radius:8px; background:#e2e8f0; color:#1d2433; font-size:13px; font-weight:600; border:none; cursor:pointer;"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>
      `,
      didOpen: () => {
        const closeHandler = () => Swal.close();
        window.addEventListener("ecert-close-swal", closeHandler, { once: true });
      },
    });
  };

  const currentTpl = templates[slideIdx];
  const previewUrl = currentTpl
    ? resolveAssetUrl(currentTpl._cert_template_path_file, currentTpl._cert_template_real_name)
    : "/cert/e-cert-cover/e-cert-cover.jpg";

  return (
    <div className="min-h-screen flex flex-col bg-gdms-bg">
      <Navbar mode="public" />

      <main className="flex-1 w-full max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8 lg:py-10">
        <div className="text-center mb-8">
          <img
            src="/logo.jpg"
            alt="โลโก้ระบบ e-Certificate"
            className="w-24 h-24 mx-auto mb-3 rounded-full object-contain bg-white p-1 shadow-md ring-2 ring-gdms-gold/60"
          />
          <h1 className="text-2xl sm:text-3xl font-bold text-gdms-navy800">
            โปรแกรมจัดทำหนังสือรับรองการอบรม e-Certificate
          </h1>
          <p className="text-gdms-muted mt-1 text-sm">
            ระบบบริหารจัดการโครงการอบรม ออกใบประกาศนียบัตรอิเล็กทรอนิกส์ และตรวจสอบความถูกต้องด้วย QR Code / Barcode
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/print-certificate"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gdms-navy800 hover:bg-gdms-navy900 text-white font-semibold text-sm shadow-sm transition border-b-2 border-gdms-gold"
            >
              <FileDown className="w-4 h-4 text-gdms-goldSoft" />
              ค้นหาและพิมพ์ใบประกาศ
            </Link>
            <Link
              href="/verify"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white hover:bg-gdms-navy50 text-gdms-navy800 border border-gdms-line font-semibold text-sm shadow-sm transition"
            >
              <ShieldCheck className="w-4 h-4 text-gdms-gold" />
              ตรวจสอบความถูกต้องใบประกาศ
            </Link>
            <Link
              href="/request-assign"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white hover:bg-gdms-navy50 text-gdms-navy800 border border-gdms-line font-semibold text-sm shadow-sm transition"
            >
              <UserPlus className="w-4 h-4 text-gdms-navy700" />
              ลงทะเบียนเข้าร่วมอบรม
            </Link>
            <button
              type="button"
              onClick={handleOpenManual}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-gdms-gold hover:bg-[#a38232] text-white font-semibold text-sm shadow-sm transition"
            >
              <BookOpen className="w-4 h-4" />
              คู่มือการใช้งานระบบ
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Certificate Sample Preview */}
          <div className="lg:col-span-8 bg-gdms-navy900 rounded-xl p-3 shadow-lg relative overflow-hidden border border-gdms-gold/40">
            <div className="aspect-[297/210] w-full bg-slate-700 rounded-xl overflow-hidden flex items-center justify-center relative">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt={currentTpl?._cert_template_name || "ตัวอย่างใบประกาศ"}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="text-slate-300 flex flex-col items-center gap-2">
                  <Award className="w-12 h-12" />
                  <span>ตัวอย่างใบประกาศนียบัตร</span>
                </div>
              )}

              {templates.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setSlideIdx((prev) => (prev - 1 + templates.length) % templates.length)
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/75 text-white p-2 rounded-full transition"
                    aria-label="ก่อนหน้า"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIdx((prev) => (prev + 1) % templates.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 bg-black/50 hover:bg-black/75 text-white p-2 rounded-full transition"
                    aria-label="ถัดไป"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
            {currentTpl && (
              <div className="text-center text-xs text-slate-300 mt-2">
                แบบใบประกาศ: {currentTpl._cert_template_name} ({slideIdx + 1}/{templates.length})
              </div>
            )}
          </div>

          {/* Login Card */}
          <div className="lg:col-span-4 bg-white rounded-xl shadow-md border border-gdms-line overflow-hidden">
            <div className="bg-gdms-navy800 px-6 py-4 border-b-2 border-gdms-gold">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <LogIn className="w-5 h-5 text-gdms-goldSoft" />
                เข้าสู่ระบบเจ้าหน้าที่
              </h2>
            </div>

            <form onSubmit={handleLogin} className="space-y-4 p-6">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  ชื่อผู้ใช้งาน (Username)
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="USERNAME"
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">
                  รหัสผ่าน (Password)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="PASSWORD"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-500 text-sm"
                />
              </div>

              {errorMsg && (
                <div className="text-sm text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                  {errorMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-gdms-navy800 hover:bg-gdms-navy900 disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg transition flex items-center justify-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                {loading ? "กำลังตรวจสอบ..." : "เข้าสู่ระบบ"}
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
