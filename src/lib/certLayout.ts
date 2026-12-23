import type { CertOrientation } from "./pdf";

export interface BlockPosition {
  /** Horizontal center as ratio 0..1 of page width (0.5 = centered) */
  x: number;
  /** Vertical top anchor as ratio 0..1 from top of page */
  y: number;
  /** Optional font/size scale multiplier (0.7 .. 1.5, default 1) */
  scale?: number;
}

export type CustomTextAlign = "left" | "center" | "right";
export type CustomTextFont = "THSarabun" | "Sarabun" | "NotoSansThai" | "Prompt";

export interface CustomTextBox {
  id: string;
  text: string;
  /** Horizontal center as ratio 0..1 of page width */
  x: number;
  /** Vertical top anchor as ratio 0..1 from top of page */
  y: number;
  /** Box width as ratio 0.15..0.95 of page width */
  width: number;
  /** Font size in PDF points (12 .. 96) */
  fontSize: number;
  fontFamily: CustomTextFont;
  align: CustomTextAlign;
  bold: boolean;
  color: string;
}

export type DraggableBlockKey = "recipient" | "project" | "dateBlock" | "signature";

export interface CertificateLayoutConfig {
  recipient: BlockPosition;
  project: BlockPosition;
  dateBlock: BlockPosition;
  signature: BlockPosition;
  customTexts?: CustomTextBox[];
  /** Show handwritten signature image on certificate (default true) */
  showSignatureImage?: boolean;
  /** Show signer name and position text on certificate (default true) */
  showSignerName?: boolean;
  /** Hex color for recipient name text (default "#0b2a5b") */
  recipientTextColor?: string;
  /** Hex color for signer name and position text (default "#1d2433") */
  signerTextColor?: string;
  /** Hex color for the signature image ("" = keep the original ink color) */
  signatureColor?: string;
  /** Signature image size in percent, independent of the signer text (50 .. 200, default 100) */
  signatureSize?: number;
}

export const SIGNATURE_SIZE_MIN = 50;
export const SIGNATURE_SIZE_MAX = 200;

export function normalizeSignatureSize(value: unknown): number {
  const n = Number(value ?? 100);
  if (!Number.isFinite(n)) return 100;
  return Math.max(SIGNATURE_SIZE_MIN, Math.min(SIGNATURE_SIZE_MAX, Math.round(n)));
}

export const CUSTOM_FONT_OPTIONS: Array<{
  value: CustomTextFont;
  label: string;
  cssFamily: string;
}> = [
  {
    value: "THSarabun",
    label: "TH Sarabun (ราชการมาตรฐาน)",
    cssFamily: "'THSarabun', 'Sarabun', sans-serif",
  },
  {
    value: "Sarabun",
    label: "Sarabun (สารบรรณสมัยใหม่)",
    cssFamily: "'Sarabun', 'THSarabun', sans-serif",
  },
  {
    value: "NotoSansThai",
    label: "Noto Sans Thai (ตัวกลมอ่านง่าย)",
    cssFamily: "'Noto Sans Thai', 'Sarabun', sans-serif",
  },
  {
    value: "Prompt",
    label: "Prompt (โมเดิร์นหัวข้อเด่น)",
    cssFamily: "'Prompt', 'Sarabun', sans-serif",
  },
];

export function getCustomFontCss(fontFamily?: CustomTextFont | string): string {
  return (
    CUSTOM_FONT_OPTIONS.find((f) => f.value === fontFamily)?.cssFamily ||
    "'THSarabun', 'Sarabun', sans-serif"
  );
}

export function createDefaultCustomText(index = 0): CustomTextBox {
  return {
    id: `txt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: index === 0 ? "ขอมอบประกาศนียบัตรนี้เพื่อเชิดชูเกียรติว่า" : "ข้อความเพิ่มเติม",
    x: 0.5,
    y: Math.min(0.65, 0.45 + index * 0.08),
    width: 0.72,
    fontSize: 24,
    fontFamily: "THSarabun",
    align: "center",
    bold: true,
    color: "#0b2a5b",
  };
}

export function getDefaultLayout(orientation: CertOrientation): CertificateLayoutConfig {
  if (orientation === "portrait") {
    return {
      recipient: { x: 0.5, y: 0.37, scale: 1 },
      project: { x: 0.5, y: 0.455, scale: 1 },
      dateBlock: { x: 0.5, y: 0.59, scale: 1 },
      signature: { x: 0.5, y: 0.72, scale: 1 },
      customTexts: [],
      showSignatureImage: true,
      showSignerName: true,
      recipientTextColor: "#0b2a5b",
      signerTextColor: "#1d2433",
    };
  }
  return {
    recipient: { x: 0.5, y: 0.35, scale: 1 },
    project: { x: 0.5, y: 0.455, scale: 1 },
    dateBlock: { x: 0.5, y: 0.585, scale: 1 },
    signature: { x: 0.5, y: 0.695, scale: 1 },
    customTexts: [],
    showSignatureImage: true,
    showSignerName: true,
    recipientTextColor: "#0b2a5b",
    signerTextColor: "#1d2433",
  };
}

export function parseLayoutConfig(
  raw: string | null | undefined,
  orientation: CertOrientation
): CertificateLayoutConfig {
  const defaults = getDefaultLayout(orientation);
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw) as Partial<CertificateLayoutConfig>;
    return {
      recipient: { ...defaults.recipient, ...(parsed.recipient || {}) },
      project: { ...defaults.project, ...(parsed.project || {}) },
      dateBlock: { ...defaults.dateBlock, ...(parsed.dateBlock || {}) },
      signature: { ...defaults.signature, ...(parsed.signature || {}) },
      customTexts: Array.isArray(parsed.customTexts) ? parsed.customTexts : [],
      showSignatureImage: parsed.showSignatureImage !== false,
      showSignerName: parsed.showSignerName !== false,
      recipientTextColor:
        typeof parsed.recipientTextColor === "string" && parsed.recipientTextColor.trim()
          ? parsed.recipientTextColor.trim()
          : "#0b2a5b",
      signerTextColor:
        typeof parsed.signerTextColor === "string" && parsed.signerTextColor.trim()
          ? parsed.signerTextColor.trim()
          : "#1d2433",
      signatureColor: /^#[0-9a-fA-F]{6}$/.test(parsed.signatureColor || "")
        ? parsed.signatureColor
        : "",
      signatureSize: normalizeSignatureSize(parsed.signatureSize),
    };
  } catch {
    return defaults;
  }
}
