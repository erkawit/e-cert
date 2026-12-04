/**
 * Verification code formatting helpers.
 * Raw code format: 16 digits -> YYYY (BE) + PPPP (project) + AAAAA (assign) + CCC (checksum)
 * Formatted display: XXXX-XXXX-XXXXX-XXX
 */
export function normalizeVerifyCode(input: string | null | undefined): string {
  if (!input) return "";
  return input.replace(/[^0-9]/g, "");
}

export function formatVerifyCode(raw: string | null | undefined): string {
  const digits = normalizeVerifyCode(raw);
  if (digits.length === 16) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 13)}-${digits.slice(13, 16)}`;
  }
  return digits || "";
}
