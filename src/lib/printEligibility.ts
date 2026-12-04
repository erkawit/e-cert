import { ProjectRow } from "./supabase";
import { formatThaiDate } from "./thai";

export interface PrintEligibilityResult {
  canPrint: boolean;
  unlockDateText: string;
  unlockTimeText: string;
  reason: string;
}

/**
 * Checks whether a certificate for the given project can be printed now.
 * Rule: Printable only AFTER the scheduled training end date & time
 * (uses _date_end_training if present, otherwise _date_start_training, combined with _time_end).
 */
export function checkPrintEligibility(
  project: Pick<ProjectRow, "_date_start_training" | "_date_end_training" | "_time_end">,
  now: Date = new Date()
): PrintEligibilityResult {
  const rawDate = (project._date_end_training || project._date_start_training || "").trim();
  if (!rawDate) {
    return { canPrint: true, unlockDateText: "", unlockTimeText: "", reason: "" };
  }

  // Parse YYYY-MM-DD (handling both CE and BE years)
  const dateMatch = rawDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (!dateMatch) {
    return { canPrint: true, unlockDateText: "", unlockTimeText: "", reason: "" };
  }

  let year = parseInt(dateMatch[1], 10);
  if (year > 2400) year -= 543;
  const month = parseInt(dateMatch[2], 10);
  const day = parseInt(dateMatch[3], 10);

  // Parse _time_end (supports HH:mm, HH:mm:ss, HH.mm)
  const rawTime = (project._time_end || "").trim();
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

  // Construct unlock timestamp in Thailand timezone (+07:00)
  const yyyy = String(year).padStart(4, "0");
  const mm = String(month).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  const hh = String(hour).padStart(2, "0");
  const mi = String(minute).padStart(2, "0");

  const unlockAt = new Date(`${yyyy}-${mm}-${dd}T${hh}:${mi}:00+07:00`);
  if (Number.isNaN(unlockAt.getTime())) {
    return { canPrint: true, unlockDateText: "", unlockTimeText: "", reason: "" };
  }

  const unlockDateText = formatThaiDate(rawDate, false);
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
    ? `พิมพ์ได้หลังเวลาสิ้นสุดการอบรม (${unlockDateText} เวลา ${unlockTimeText} เป็นต้นไป)`
    : `พิมพ์ได้ตั้งแต่วันที่ ${unlockDateText} เป็นต้นไป`;

  return {
    canPrint: false,
    unlockDateText,
    unlockTimeText,
    reason,
  };
}
