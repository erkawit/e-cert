import type { CertOrientation } from "./pdf";

export interface BlockPosition {
  /** Horizontal center as ratio 0..1 of page width (0.5 = centered) */
  x: number;
  /** Vertical top anchor as ratio 0..1 from top of page */
  y: number;
  /** Optional font/size scale multiplier (0.7 .. 1.5, default 1) */
  scale?: number;
}

export type DraggableBlockKey = "recipient" | "project" | "dateBlock" | "signature";

export interface CertificateLayoutConfig {
  recipient: BlockPosition;
  project: BlockPosition;
  dateBlock: BlockPosition;
  signature: BlockPosition;
}

export function getDefaultLayout(orientation: CertOrientation): CertificateLayoutConfig {
  if (orientation === "portrait") {
    return {
      recipient: { x: 0.5, y: 0.37, scale: 1 },
      project: { x: 0.5, y: 0.455, scale: 1 },
      dateBlock: { x: 0.5, y: 0.59, scale: 1 },
      signature: { x: 0.5, y: 0.72, scale: 1 },
    };
  }
  return {
    recipient: { x: 0.5, y: 0.35, scale: 1 },
    project: { x: 0.5, y: 0.455, scale: 1 },
    dateBlock: { x: 0.5, y: 0.585, scale: 1 },
    signature: { x: 0.5, y: 0.695, scale: 1 },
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
    };
  } catch {
    return defaults;
  }
}
