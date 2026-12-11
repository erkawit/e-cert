import { ProjectRow } from "./supabase";

export interface JoinEligibilityResult {
  canJoin: boolean;
  deadlineText: string;
  reason: string;
}

function parseDateParts(raw: string): { year: number; month: number; day: number } | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD (CE or BE)
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    let year = parseInt(m[1], 10);
    if (year > 2400) year -= 543;
    return { year, month: parseInt(m[2], 10), day: parseInt(m[3], 10) };
  }

  // DD/MM/YYYY (BE or CE)
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) {
    let year = parseInt(m[3], 10);
    if (year > 2400) year -= 543;
    return { year, month: parseInt(m[2], 10), day: parseInt(m[1], 10) };
  }

  return null;
}

/**
 * Checks whether a user can still register/join a training project.
 * Rule: Registration is allowed until September 30 (30 กันยายน) of the training's fiscal year:
 * - Training in Jan–Sep of year Y -> cutoff is Sep 30 of year Y (23:59:59 +07:00)
 * - Training in Oct–Dec of year Y -> cutoff is Sep 30 of year Y+1 (Thai fiscal year, 23:59:59 +07:00)
 * If current time exceeds that cutoff, joining is closed.
 */
export function checkJoinEligibility(
  project: Pick<ProjectRow, "_date_start_training" | "_date_end_training">,
  now: Date = new Date()
): JoinEligibilityResult {
  const rawDate = (project._date_end_training || project._date_start_training || "").trim();
  if (!rawDate) {
    return { canJoin: true, deadlineText: "", reason: "" };
  }

  const parts = parseDateParts(rawDate);
  if (!parts) {
    return { canJoin: true, deadlineText: "", reason: "" };
  }

  // Thai fiscal year ends on Sep 30:
  // Oct–Dec belong to the fiscal year ending Sep 30 of the following calendar year.
  const cutoffCeYear = parts.month >= 10 ? parts.year + 1 : parts.year;
  const cutoffBeYear = cutoffCeYear + 543;

  const cutoffAt = new Date(`${String(cutoffCeYear).padStart(4, "0")}-09-30T23:59:59+07:00`);
  const deadlineText = `30 กันยายน ${cutoffBeYear}`;

  if (now.getTime() <= cutoffAt.getTime()) {
    return {
      canJoin: true,
      deadlineText,
      reason: "",
    };
  }

  return {
    canJoin: false,
    deadlineText,
    reason: `หมดเขตลงทะเบียนเข้าร่วมอบรมแล้ว (สิ้นสุดวันที่ ${deadlineText})`,
  };
}
