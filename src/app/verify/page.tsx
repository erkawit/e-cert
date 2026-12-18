"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  ShieldAlert,
  Search,
  Loader2,
  Calendar,
  MapPin,
  Clock,
  User,
  Building2,
  Award,
  CheckCircle2,
  QrCode,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { formatThaiDate } from "@/lib/thai";
import { formatVerifyCode, normalizeVerifyCode } from "@/lib/verifyCode";
import { swalLoading, swalClose } from "@/lib/swal";

interface VerifiedCert {
  verifyCode: string;
  formattedCode: string;
  assignmentId: number;
  projectId: number;
  recipientName: string;
  position: string;
  department: string;
  projectName: string;
  details: string;
  idpHours: string | null;
  trainingLocation: string;
  dateStart: string | null;
  dateEnd: string | null;
  assignedAt: string;
  signerName: string;
  signerPositions: string[];
}

interface VerifyApiResponse {
  valid: boolean;
  code?: string;
  message?: string;
  certificate?: VerifiedCert;
}

function VerifyContent() {
  const searchParams = useSearchParams();
  const initialCode = searchParams.get("code") || "";

  const [codeInput, setCodeInput] = useState(
    initialCode ? formatVerifyCode(initialCode) : ""
  );
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<VerifyApiResponse | null>(null);

  const runVerify = async (rawCode: string) => {
    const digits = normalizeVerifyCode(rawCode);
    if (!digits) return;
    setLoading(true);
    swalLoading("กำลังตรวจสอบความถูกต้องของใบประกาศ...", "กรุณารอสักครู่");
    try {
      const res = await fetch(`/api/verify?code=${encodeURIComponent(digits)}`);
      const data = (await res.json()) as VerifyApiResponse;
      setResult(data);
    } catch {
      setResult({
        valid: false,
        message: "ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อตรวจสอบได้ กรุณาลองใหม่อีกครั้ง",
      });
    } finally {
      setLoading(false);
      swalClose();
    }
  };

  useEffect(() => {
    if (initialCode) {
      setCodeInput(formatVerifyCode(initialCode));
      runVerify(initialCode);
    }
  }, [initialCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runVerify(codeInput);
  };

  return (
    <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-8 sm:py-10">
      {/* Header Card */}
      <div className="bg-white rounded-xl shadow-sm border border-gdms-line overflow-hidden mb-6">
        <div className="bg-gdms-navy800 px-6 py-4 border-b-2 border-gdms-gold flex items-center gap-4">
          <img
            src="/logo.jpg"
            alt="โลโก้ระบบ e-Certificate"
            className="w-14 h-14 rounded-full object-contain bg-white p-1 ring-2 ring-gdms-gold/70 shrink-0"
          />
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-6 h-6 text-gdms-goldSoft shrink-0" />
              ตรวจสอบความถูกต้องของใบประกาศนียบัตร
            </h1>
            <p className="text-xs sm:text-sm text-gdms-goldSoft/90 mt-0.5">
              กรอกรหัสตัวเลข 16 หลักที่ปรากฏใต้บาร์โค้ดด้านหลังใบประกาศ หรือสแกน QR Code เพื่อยืนยันว่าเป็นเอกสารที่ออกจากระบบของหน่วยงานจริง
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <QrCode className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="เช่น 2568-0049-01819-482 หรือ 2568004901819482"
              className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono text-sm tracking-wide"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !normalizeVerifyCode(codeInput)}
            className="px-6 py-3 bg-gdms-navy800 hover:bg-gdms-navy900 text-white font-semibold rounded-xl transition flex items-center justify-center gap-2 text-sm disabled:opacity-50 border-b-2 border-gdms-gold"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
            ตรวจสอบ
          </button>
        </form>
      </div>

      {/* Verification Result */}
      {result && result.valid && result.certificate && (
        <div className="bg-white rounded-2xl shadow-md border-2 border-emerald-500 overflow-hidden">
          <div className="bg-emerald-600 text-white px-6 py-4 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-7 h-7 shrink-0" />
              <div>
                <div className="font-bold text-base sm:text-lg">
                  ผ่านการตรวจสอบ — เอกสารออกโดยระบบของหน่วยงานจริง
                </div>
                <div className="text-emerald-100 text-xs">
                  Verified Authentic e-Certificate
                </div>
              </div>
            </div>
            <span className="font-mono text-xs sm:text-sm bg-white/15 border border-white/30 px-3 py-1 rounded-lg">
              {result.certificate.formattedCode}
            </span>
          </div>

          <div className="p-6 space-y-5">
            <div className="bg-slate-50 rounded-xl p-4 border border-slate-200">
              <div className="text-xs font-medium text-slate-500 mb-1 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-sky-600" />
                ชื่อผู้ได้รับหนังสือรับรอง
              </div>
              <div className="text-xl font-bold text-slate-900">
                {result.certificate.recipientName}
              </div>
              {(result.certificate.position || result.certificate.department) && (
                <div className="text-sm text-slate-600 mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  {result.certificate.position && (
                    <span>ตำแหน่ง: {result.certificate.position}</span>
                  )}
                  {result.certificate.department && (
                    <span className="inline-flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-slate-400" />
                      {result.certificate.department}
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex items-start gap-3">
                <Award className="w-5 h-5 text-sky-600 shrink-0 mt-0.5" />
                <div>
                  <div className="text-xs text-slate-500">โครงการ / หลักสูตรอบรม</div>
                  <div className="font-semibold text-slate-900 text-base">
                    {result.certificate.projectName}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <Calendar className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs text-slate-500">วันที่อบรม</div>
                    <div className="font-medium text-slate-800">
                      {formatThaiDate(result.certificate.dateStart)}
                      {result.certificate.dateEnd
                        ? ` ถึง ${formatThaiDate(result.certificate.dateEnd)}`
                        : ""}
                    </div>
                  </div>
                </div>

                {Number(result.certificate.idpHours || 0) > 0 && (
                  <div className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-lg border border-slate-100">
                    <Clock className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs text-slate-500">จำนวนชั่วโมงอบรม</div>
                      <div className="font-medium text-slate-800">
                        {result.certificate.idpHours} ชั่วโมง
                      </div>
                    </div>
                  </div>
                )}

                {result.certificate.trainingLocation && (
                  <div className="flex items-start gap-2.5 bg-slate-50 p-3 rounded-lg border border-slate-100 sm:col-span-2">
                    <MapPin className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs text-slate-500">สถานที่อบรม</div>
                      <div className="font-medium text-slate-800">
                        {result.certificate.trainingLocation}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {result.certificate.signerName && (
                <div className="border-t border-slate-200 pt-4 mt-2">
                  <div className="text-xs text-slate-500 mb-1">ผู้ลงนามรับรอง</div>
                  <div className="font-semibold text-slate-900">
                    {result.certificate.signerName}
                  </div>
                  {result.certificate.signerPositions.map((pos, i) => (
                    <div key={i} className="text-xs text-slate-600">
                      {pos}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {result && !result.valid && (
        <div className="bg-white rounded-2xl shadow-sm border-2 border-rose-300 p-6 flex items-start gap-4">
          <ShieldAlert className="w-8 h-8 text-rose-600 shrink-0" />
          <div>
            <h2 className="text-lg font-bold text-rose-700">
              ไม่พบข้อมูลใบประกาศนียบัตรในระบบ
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {result.message || "รหัสตรวจสอบไม่ถูกต้องหรือไม่อยู่ในฐานข้อมูลของหน่วยงาน"}
            </p>
            <p className="text-xs text-slate-500 mt-2">
              กรุณาตรวจสอบตัวเลข 16 หลักใต้บาร์โค้ดด้านหลังใบประกาศนียบัตรอีกครั้ง
            </p>
          </div>
        </div>
      )}
    </main>
  );
}

export default function VerifyPage() {
  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar mode="public" />
      <Suspense
        fallback={
          <div className="flex-1 flex items-center justify-center p-12 text-slate-500">
            <Loader2 className="w-6 h-6 animate-spin mr-2" />
            กำลังโหลด...
          </div>
        }
      >
        <VerifyContent />
      </Suspense>
    </div>
  );
}
