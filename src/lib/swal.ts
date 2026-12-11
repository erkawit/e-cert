import Swal from "sweetalert2";

const GDMS_NAVY = "#0b2a5b";
const GDMS_GOLD = "#b8963e";
const GDMS_DANGER = "#9b2c2c";

/**
 * Shows a non-dismissible GDMS-styled loading modal while performing async operations.
 */
export function swalLoading(title = "กำลังดำเนินการ...", text = "กรุณารอสักครู่") {
  Swal.fire({
    title,
    text,
    allowOutsideClick: false,
    allowEscapeKey: false,
    showConfirmButton: false,
    background: "#ffffff",
    color: "#1d2433",
    customClass: {
      popup: "rounded-xl border-2 border-[#b8963e] shadow-xl",
      title: "!text-[#0b2a5b] !text-lg !font-bold",
    },
    didOpen: () => {
      Swal.showLoading();
    },
  });
}

/**
 * Closes any open SweetAlert2 loading modal.
 */
export function swalClose() {
  if (Swal.isVisible()) {
    Swal.close();
  }
}

/**
 * Shows a GDMS-styled success dialog.
 */
export function swalSuccess(title: string, text?: string) {
  return Swal.fire({
    icon: "success",
    title,
    text,
    confirmButtonText: "ตกลง",
    confirmButtonColor: GDMS_NAVY,
    iconColor: "#059669",
    customClass: {
      popup: "rounded-xl border border-[#dbe2ec] shadow-xl",
      title: "!text-[#0b2a5b] !text-lg !font-bold",
    },
  });
}

/**
 * Shows a GDMS-styled error dialog.
 */
export function swalError(title: string, text?: string) {
  return Swal.fire({
    icon: "error",
    title,
    text,
    confirmButtonText: "ตกลง",
    confirmButtonColor: GDMS_DANGER,
    customClass: {
      popup: "rounded-xl border border-[#dbe2ec] shadow-xl",
      title: "!text-[#9b2c2c] !text-lg !font-bold",
    },
  });
}

/**
 * Shows a GDMS-styled warning dialog.
 */
export function swalWarning(title: string, text?: string) {
  return Swal.fire({
    icon: "warning",
    title,
    text,
    confirmButtonText: "รับทราบ",
    confirmButtonColor: GDMS_NAVY,
    iconColor: GDMS_GOLD,
    customClass: {
      popup: "rounded-xl border border-[#dbe2ec] shadow-xl",
      title: "!text-[#0b2a5b] !text-lg !font-bold",
    },
  });
}

/**
 * Shows a GDMS-styled confirmation dialog and returns true if confirmed.
 */
export async function swalConfirm(options: {
  title: string;
  text?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}): Promise<boolean> {
  const result = await Swal.fire({
    icon: "question",
    title: options.title,
    text: options.text,
    showCancelButton: true,
    confirmButtonText: options.confirmText || "ยืนยัน",
    cancelButtonText: options.cancelText || "ยกเลิก",
    confirmButtonColor: options.danger ? GDMS_DANGER : GDMS_NAVY,
    cancelButtonColor: "#64748b",
    iconColor: GDMS_GOLD,
    reverseButtons: true,
    customClass: {
      popup: "rounded-xl border border-[#dbe2ec] shadow-xl",
      title: "!text-[#0b2a5b] !text-lg !font-bold",
    },
  });
  return result.isConfirmed;
}

/**
 * Shows a subtle non-blocking toast notification in the top-right corner.
 */
export function swalToast(
  icon: "success" | "error" | "warning" | "info",
  title: string
) {
  return Swal.fire({
    toast: true,
    position: "top-end",
    icon,
    title,
    showConfirmButton: false,
    timer: 2200,
    timerProgressBar: true,
    background: "#ffffff",
    color: "#0b2a5b",
    customClass: {
      popup: "rounded-lg border border-[#b8963e]/60 shadow-lg",
    },
  });
}
