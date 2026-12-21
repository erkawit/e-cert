import path from "path";

export const NAS_DISPLAY_IP = process.env.NAS_DISPLAY_IP || "10.34.20.4";

/**
 * Root directory for NAS files.
 * In production inside the LAN, set NAS_ROOT_PATH in .env.local to the mounted NAS share,
 * e.g. Z:\\ or \\\\10.34.20.4\\shared or /mnt/nas
 */
export const NAS_ROOT = path.resolve(
  process.env.NAS_ROOT_PATH || path.join(process.cwd(), "nas-storage")
);

export const NAS_DB_DIR = path.resolve(path.join(process.cwd(), "nas-data"));
export const NAS_DB_PATH = path.join(NAS_DB_DIR, "db.json");

export const SESSION_COOKIE_NAME = "nas_portal_session";
export const SESSION_SECRET =
  process.env.NAS_SESSION_SECRET || "nas-portal-10-34-20-4-secret-key-2026";

/**
 * Resolves a relative path inside NAS_ROOT safely, preventing path traversal attacks.
 */
export function resolveSafeNasPath(relativePath = ""): {
  fullPath: string;
  normalizedRel: string;
} {
  const cleaned = relativePath.replace(/\\/g, "/").replace(/^\/+/, "");
  const fullPath = path.resolve(NAS_ROOT, cleaned);
  const rootWithSep = NAS_ROOT.endsWith(path.sep)
    ? NAS_ROOT
    : NAS_ROOT + path.sep;

  if (fullPath !== NAS_ROOT && !fullPath.startsWith(rootWithSep)) {
    throw new Error("Invalid path: access outside NAS root is forbidden");
  }

  const normalizedRel = path
    .relative(NAS_ROOT, fullPath)
    .replace(/\\/g, "/");

  return { fullPath, normalizedRel };
}
