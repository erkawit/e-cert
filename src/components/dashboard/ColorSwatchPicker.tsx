"use client";

import { Sparkles } from "lucide-react";
import { ColorPaletteSuggestion } from "@/lib/colorSuggest";

interface Props {
  value: string;
  onChange: (hex: string) => void;
  palette: ColorPaletteSuggestion;
  pickerTitle?: string;
  compact?: boolean;
}

export function ColorSwatchPicker({
  value,
  onChange,
  palette,
  pickerTitle = "เลือกสีตัวอักษรเอง",
  compact = false,
}: Props) {
  const current = (value || "#0b2a5b").toLowerCase();

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!compact && (
        <span
          className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-gdms-navy50 text-gdms-navy800 border border-gdms-line mr-0.5"
          title={`วิเคราะห์จากสีพื้นหลังกระดาษ (${palette.bgSampleHex})`}
        >
          <Sparkles className="w-2.5 h-2.5 text-gdms-gold" />
          <span
            className="w-2 h-2 rounded-full border border-slate-300 shrink-0"
            style={{ backgroundColor: palette.bgSampleHex }}
          />
          แนะนำ: {palette.toneLabel}
        </span>
      )}

      {palette.swatches.map((sw) => {
        const active = current === sw.hex.toLowerCase();
        return (
          <button
            key={sw.hex}
            type="button"
            onClick={() => onChange(sw.hex)}
            style={{ backgroundColor: sw.hex }}
            className={`relative w-5 h-5 rounded-full border transition shrink-0 ${
              active
                ? "ring-2 ring-sky-500 border-white scale-110 shadow-xs"
                : "border-slate-300 hover:scale-105"
            }`}
            title={`${sw.recommended ? "★ แนะนำ — " : ""}${sw.label} (${sw.hex})`}
          >
            {sw.recommended && !active && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-gdms-gold border border-white" />
            )}
          </button>
        );
      })}

      <input
        type="color"
        value={/^#[0-9a-fA-F]{6}$/.test(value || "") ? value : "#0b2a5b"}
        onChange={(e) => onChange(e.target.value)}
        className="w-6 h-6 rounded cursor-pointer border border-gdms-line shrink-0"
        title={pickerTitle}
      />
    </div>
  );
}
