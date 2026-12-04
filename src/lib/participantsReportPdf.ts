import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { ProjectRow, UserAssignProjectRow } from "./supabase";
import { formatThaiDate, toThaiDigits } from "./thai";
import { formatVerifyCode } from "./verifyCode";

async function fetchBytes(url: string): Promise<Uint8Array | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null;
  }
}

function fitText(
  text: string,
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  size: number,
  maxWidth: number
): string {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "-";
  if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean;
  let out = clean;
  while (out.length > 1 && font.widthOfTextAtSize(out + "…", size) > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + "…";
}

function wrapLines(
  text: string,
  font: Awaited<ReturnType<PDFDocument["embedFont"]>>,
  size: number,
  maxWidth: number
): string[] {
  const words = (text || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (font.widthOfTextAtSize(test, size) <= maxWidth) {
      current = test;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates an official A4 Portrait PDF Report listing all participants of a training project.
 */
export async function generateParticipantsReportPdfBytes(
  project: ProjectRow,
  participants: UserAssignProjectRow[]
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.registerFontkit(fontkit);

  const [regularBytes, boldBytes, logoBytes] = await Promise.all([
    fetchBytes("/font/THSarabun/THSarabun.ttf"),
    fetchBytes("/font/THSarabun/THSarabun%20Bold.ttf"),
    fetchBytes("/logo.jpg"),
  ]);

  if (!regularBytes || !boldBytes) {
    throw new Error("ไม่พบไฟล์ฟอนต์ THSarabun ใน /font/THSarabun/");
  }

  const fontRegular = await pdfDoc.embedFont(regularBytes);
  const fontBold = await pdfDoc.embedFont(boldBytes);
  const logoImg = logoBytes ? await pdfDoc.embedJpg(logoBytes).catch(() => null) : null;

  // A4 Portrait: 595.28 x 841.89 pt
  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const marginX = 36;
  const tableW = pageWidth - marginX * 2; // 523.28 pt
  const footerY = 30;
  const bottomLimitY = 56;

  const navy = rgb(0.043, 0.165, 0.357);     // #0b2a5b
  const gold = rgb(0.722, 0.588, 0.243);     // #b8963e
  const darkInk = rgb(0.11, 0.14, 0.2);      // #1d2433
  const muted = rgb(0.37, 0.42, 0.49);
  const borderGray = rgb(0.82, 0.85, 0.9);
  const zebraBg = rgb(0.96, 0.97, 0.99);
  const white = rgb(1, 1, 1);

  // Table column definitions (sum = 523.28)
  const cols = [
    { key: "idx", label: "ลำดับ", width: 38, align: "center" as const },
    { key: "name", label: "ชื่อ - นามสกุล", width: 148, align: "left" as const },
    { key: "pos", label: "ตำแหน่ง / ระดับ", width: 135, align: "left" as const },
    { key: "part", label: "ฝ่าย / กลุ่มงาน", width: 112, align: "left" as const },
    { key: "code", label: "รหัสใบประกาศ", width: 90.28, align: "center" as const },
  ];

  const drawTableHeader = (
    page: ReturnType<PDFDocument["addPage"]>,
    topY: number
  ): number => {
    const headerH = 24;
    page.drawRectangle({
      x: marginX,
      y: topY - headerH,
      width: tableW,
      height: headerH,
      color: navy,
    });

    let curX = marginX;
    for (const col of cols) {
      const tw = fontBold.widthOfTextAtSize(col.label, 13.5);
      const tx =
        col.align === "center"
          ? curX + (col.width - tw) / 2
          : curX + 6;
      page.drawText(col.label, {
        x: tx,
        y: topY - 16.5,
        size: 13.5,
        font: fontBold,
        color: white,
      });
      curX += col.width;
    }

    return topY - headerH;
  };

  // Build Page 1 with full report header
  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let cursorY = pageHeight - 36;

  if (logoImg) {
    const logoSize = 48;
    page.drawImage(logoImg, {
      x: marginX,
      y: cursorY - logoSize,
      width: logoSize,
      height: logoSize,
    });
  }

  const headerTextX = logoImg ? marginX + 58 : marginX;
  const headerMaxW = pageWidth - marginX - headerTextX;

  page.drawText("รายงานรายชื่อผู้เข้าร่วมอบรม (e-Certificate)", {
    x: headerTextX,
    y: cursorY - 16,
    size: 20,
    font: fontBold,
    color: navy,
  });

  const projLines = wrapLines(
    `โครงการ: ${toThaiDigits(project._project_name)}`,
    fontBold,
    14.5,
    headerMaxW
  );
  let metaY = cursorY - 34;
  for (const line of projLines.slice(0, 2)) {
    page.drawText(line, {
      x: headerTextX,
      y: metaY,
      size: 14.5,
      font: fontBold,
      color: darkInk,
    });
    metaY -= 16;
  }

  // Date / Time / Hours / Location / Total summary line
  const dStart = formatThaiDate(project._date_start_training, false);
  const dEnd = project._date_end_training
    ? formatThaiDate(project._date_end_training, false)
    : "";
  const dateText = dStart
    ? dEnd
      ? `วันที่ ${dStart} - ${dEnd}`
      : `วันที่ ${dStart}`
    : "-";
  const timeText =
    project._time_start && project._time_end
      ? `เวลา ${toThaiDigits(project._time_start)} - ${toThaiDigits(project._time_end)} น.`
      : "";
  const hoursText =
    Number(project._idp_count_hours || 0) > 0
      ? `จำนวน ${toThaiDigits(project._idp_count_hours || "0")} ชั่วโมง`
      : "";
  const summaryLine = [dateText, timeText, hoursText].filter(Boolean).join("   |   ");

  const blockY = Math.min(metaY, cursorY - 58);
  page.drawText(summaryLine, {
    x: marginX,
    y: blockY,
    size: 13,
    font: fontRegular,
    color: muted,
  });

  const locAndCount = `สถานที่: ${toThaiDigits(project._training_location || "-")}   |   ผู้เข้าร่วมทั้งหมด: ${toThaiDigits(participants.length)} คน`;
  page.drawText(fitText(locAndCount, fontRegular, 13, tableW), {
    x: marginX,
    y: blockY - 16,
    size: 13,
    font: fontRegular,
    color: muted,
  });

  // Gold accent divider
  const dividerY = blockY - 26;
  page.drawLine({
    start: { x: marginX, y: dividerY },
    end: { x: pageWidth - marginX, y: dividerY },
    thickness: 1.5,
    color: gold,
  });

  cursorY = drawTableHeader(page, dividerY - 10);
  const rowH = 22;

  for (let i = 0; i < participants.length; i++) {
    if (cursorY - rowH < bottomLimitY) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      // Compact continuation header
      page.drawText(
        fitText(`รายงานรายชื่อผู้เข้าร่วมอบรม: ${project._project_name}`, fontBold, 13, tableW),
        {
          x: marginX,
          y: pageHeight - 36,
          size: 13,
          font: fontBold,
          color: navy,
        }
      );
      cursorY = drawTableHeader(page, pageHeight - 48);
    }

    const pt = participants[i];
    const rowBottomY = cursorY - rowH;

    // Alternating row fill
    if (i % 2 === 1) {
      page.drawRectangle({
        x: marginX,
        y: rowBottomY,
        width: tableW,
        height: rowH,
        color: zebraBg,
      });
    }

    // Row border
    page.drawRectangle({
      x: marginX,
      y: rowBottomY,
      width: tableW,
      height: rowH,
      borderColor: borderGray,
      borderWidth: 0.5,
    });

    const fullName = `${pt._front_name || ""}${pt._fname || ""} ${pt._lname || ""}`.trim();
    const posText = `${pt._position || ""} ${pt._lposition || ""}`.trim();
    const partText = pt._part || "-";
    const codeText = pt._verify_code ? formatVerifyCode(pt._verify_code) : "-";

    const values = [
      String(i + 1),
      fullName,
      posText,
      partText,
      codeText,
    ];

    let curX = marginX;
    for (let c = 0; c < cols.length; c++) {
      const col = cols[c];
      const fontSize = col.key === "code" ? 10.5 : 12.5;
      const val = fitText(values[c], fontRegular, fontSize, col.width - 10);
      const tw = fontRegular.widthOfTextAtSize(val, fontSize);
      const tx =
        col.align === "center"
          ? curX + (col.width - tw) / 2
          : curX + 5;
      page.drawText(val, {
        x: tx,
        y: rowBottomY + 6.5,
        size: fontSize,
        font: fontRegular,
        color: darkInk,
      });

      // Vertical cell separator
      if (c > 0) {
        page.drawLine({
          start: { x: curX, y: rowBottomY },
          end: { x: curX, y: cursorY },
          thickness: 0.4,
          color: borderGray,
        });
      }
      curX += col.width;
    }

    cursorY = rowBottomY;
  }

  // Page numbers & print timestamp footer on every page
  const allPages = pdfDoc.getPages();
  const totalPages = allPages.length;
  const printDateStr = formatThaiDate(new Date().toISOString().slice(0, 10), false);

  allPages.forEach((p, idx) => {
    p.drawLine({
      start: { x: marginX, y: footerY + 12 },
      end: { x: pageWidth - marginX, y: footerY + 12 },
      thickness: 0.5,
      color: borderGray,
    });
    p.drawText(`ออกรายงานจากระบบ e-Certificate วันที่ ${printDateStr}`, {
      x: marginX,
      y: footerY,
      size: 10.5,
      font: fontRegular,
      color: muted,
    });
    const pageLabel = `หน้า ${toThaiDigits(idx + 1)} / ${toThaiDigits(totalPages)}`;
    const lw = fontRegular.widthOfTextAtSize(pageLabel, 10.5);
    p.drawText(pageLabel, {
      x: pageWidth - marginX - lw,
      y: footerY,
      size: 10.5,
      font: fontRegular,
      color: muted,
    });
  });

  return pdfDoc.save();
}
