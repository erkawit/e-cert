import { ProjectRow } from "./supabase";
import { formatThaiDate } from "./thai";

export interface PrintEligibilityResult {
  canPrint: boolean;
  unlockDateText: string;
  unlockTimeText: string;
  reason: string;
}

function parseDateParts(raw: string): { year: number; month: number; day: number } | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD (ISO or BE)
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    let year = parseInt(m[1], 10);
    if (year > 2400) year -= 543;
    return { year, month: parseInt(m[2], 10), day: parseInt(m[3], 10) };
  }

  // DD/MM/YYYY (Thai BE or CE)
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) {
    let year = parseInt(m[3], 10);
    if (year > 2400) year -= 543;
    return { year, month: parseInt(m[2], 10), day: parseInt(m[1], 10) };
  }

  return null;
}

/**
 * Checks whether a certificate for the given project can be printed now.
 * Rule: Printable ONLY from the training date onward AND after the scheduled training end time
 * (_date_end_training or _date_start_training, combined with _time_end in Asia/Bangkok +07:00).
 */
export function checkPrintEligibility(
  project: Pick<
    ProjectRow,
    "_date_start_training" | "_date_end_training" | "_time_end" | "_cert_type"
  >,
  now: Date = new Date()
): PrintEligibilityResult {
  // Non-training certificates (บุคลากรดีเด่น, เกียรติคุณ, อื่นๆ) without an explicit future date can be printed immediately;
  // if a date is specified, printable starting at 00:00 of that date.
  const isTraining = !project._cert_type || project._cert_type === "training";
  const rawDate = (project._date_end_training || project._date_start_training || "").trim();
  if (!rawDate) {
    return { canPrint: true, unlockDateText: "", unlockTimeText: "", reason: "" };
  }

  const parts = parseDateParts(rawDate);
  if (!parts) {
    return { canPrint: true, unlockDateText: "", unlockTimeText: "", reason: "" };
  }

  // Parse _time_end (supports HH:mm, HH:mm:ss, HH.mm) — applied strictly for training certificates
  const rawTime = isTraining ? (project._time_end || "").trim() : "";
  let hour = 0;
  let minute = 0;
  let hasEndTime = false;

  if (rawTime) {
    const timeMatch = rawTime.match(/^(\d{1,2})[:.](\d{2})/);
    if (timeMatch) {
      hour = Math.min(23, Math.max(0, parseInt(timeMatch[1], 10)));
      minute = Math.min(59, Math.max(0, parseInt(timeMatch[2], 10)));
      hasEndTime = true;
    }
  }

  const yyyy = String(parts.year).padStart(4, "0");
  const mm = String(parts.month).padStart(2, "0");
  const dd = String(parts.day).padStart(2, "0");
  const hh = String(hour).padStart(2, "0");
  const mi = String(minute).padStart(2, "0");

  const unlockAt = new Date(`${yyyy}-${mm}-${dd}T${hh}:${mi}:00+07:00`);
  if (Number.isNaN(unlockAt.getTime())) {
    return { canPrint: true, unlockDateText: "", unlockTimeText: "", reason: "" };
  }

  const unlockDateText = formatThaiDate(`${yyyy}-${mm}-${dd}`, false);
  const unlockTimeText = hasEndTime ? `${hh}:${mi} น.` : "";

  if (now.getTime() >= unlockAt.getTime()) {
    return {
      canPrint: true,
      unlockDateText,
      unlockTimeText,
      reason: "",
    };
  }

  const reason = hasEndTime
    ? `ยังไม่ถึงกำหนดพิมพ์ (พิมพ์ได้วันที่ ${unlockDateText} หลังเวลา ${unlockTimeText} เป็นต้นไป)`
    : `ยังไม่ถึงวันอบรม (พิมพ์ได้ตั้งแต่วันที่ ${unlockDateText} เป็นต้นไป)`;

  return {
    canPrint: false,
    unlockDateText,
    unlockTimeText,
    reason,
  };
}
