import { ProjectRow } from "./supabase";

export type CertTypeKey = "training" | "outstanding" | "honor" | "other";

export interface CertTypeOption {
  value: CertTypeKey;
  label: string;
  shortLabel: string;
  badgeClass: string;
  description: string;
}

export const CERT_TYPE_OPTIONS: CertTypeOption[] = [
  {
    value: "training",
    label: "ใบประกาศการอบรม / สัมมนา",
    shortLabel: "การอบรม",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    description: "สำหรับโครงการอบรม สัมมนา และเก็บชั่วโมง IDP",
  },
  {
    value: "outstanding",
    label: "ใบประกาศข้าราชการ พนักงานราชการ ลูกจ้างชั่วคราวดีเด่น",
    shortLabel: "บุคลากรดีเด่น",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-300",
    description: "สำหรับประกาศเกียรติคุณบุคลากรดีเด่นประจำปี",
  },
  {
    value: "honor",
    label: "ใบประกาศเกียรติคุณ / ยกย่องเชิดชูเกียรติ ด้านต่างๆ",
    shortLabel: "เกียรติคุณ",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
    description: "สำหรับเชิดชูเกียรติ วิทยากร คณะทำงาน หรือผู้ทำคุณประโยชน์",
  },
  {
    value: "other",
    label: "ใบประกาศประเภทอื่นๆ",
    shortLabel: "ประเภทอื่นๆ",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    description: "ใบประกาศรูปแบบพิเศษอื่นๆ ที่กำหนดชื่อประเภทเองได้",
  },
];

export function getCertTypeOption(
  certType?: string | null
): CertTypeOption {
  const key = (certType || "training") as CertTypeKey;
  return (
    CERT_TYPE_OPTIONS.find((opt) => opt.value === key) || CERT_TYPE_OPTIONS[0]
  );
}

export function getCertTypeDisplayLabel(
  project: Pick<ProjectRow, "_cert_type" | "_cert_type_label">
): string {
  if (project._cert_type === "other" && project._cert_type_label?.trim()) {
    return project._cert_type_label.trim();
  }
  return getCertTypeOption(project._cert_type).label;
}

export function isTrainingCert(
  project: Pick<ProjectRow, "_cert_type">
): boolean {
  return !project._cert_type || project._cert_type === "training";
}

export function isRecipientsOnlyProject(
  project: Pick<ProjectRow, "_recipients_only">
): boolean {
  return String(project._recipients_only || "0") === "1";
}

export function isManualAddAllowed(
  project: Pick<ProjectRow, "_allow_manual_add">
): boolean {
  return String(project._allow_manual_add || "0") === "1";
}
