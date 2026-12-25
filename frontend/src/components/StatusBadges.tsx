import React from "react";
import { cn } from "@/utils/format";

export const ScreeningBadge: React.FC<{ result?: string | null }> = ({ result }) => {
  const val = result || "Pending";
  const styles: Record<string, string> = {
    Positive: "bg-[#EF4444]/15 text-[#DC2626] border-[#EF4444]/30",
    Negative: "bg-[#10B981]/15 text-[#059669] border-[#10B981]/30",
    Uncertain: "bg-[#F59E0B]/15 text-[#B45309] border-[#F59E0B]/30",
    Unknown: "bg-[#64748B]/15 text-[#334155] border-[#64748B]/30",
    Pending: "bg-[#3B82F6]/15 text-[#2563EB] border-[#3B82F6]/30",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[val] || styles.Unknown
      )}
    >
      <span
        className={cn(
          "h-1.5 w-1.5 rounded-full",
          val === "Positive" && "bg-[#EF4444]",
          val === "Negative" && "bg-[#10B981]",
          val === "Uncertain" && "bg-[#F59E0B]",
          val === "Unknown" && "bg-[#64748B]",
          val === "Pending" && "bg-[#3B82F6]"
        )}
      />
      {val}
    </span>
  );
};

export const DemoBadge: React.FC<{ isDemo?: boolean }> = ({ isDemo }) => {
  if (!isDemo) return null;
  return (
    <span className="inline-flex items-center rounded border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#B45309]">
      DEMO DATA
    </span>
  );
};

export const StatusPill: React.FC<{ status: string }> = ({ status }) => {
  const lower = status.toLowerCase();
  let cls = "bg-[#3B82F6]/15 text-[#2563EB] border-[#3B82F6]/30";
  if (lower.includes("verified") || lower.includes("confirmed") || lower.includes("online") || lower.includes("closed")) {
    cls = "bg-[#10B981]/15 text-[#059669] border-[#10B981]/30";
  } else if (lower.includes("maintenance") || lower.includes("awaiting") || lower.includes("pending") || lower.includes("retest")) {
    cls = "bg-[#F59E0B]/15 text-[#B45309] border-[#F59E0B]/30";
  } else if (lower.includes("tamper") || lower.includes("offline") || lower.includes("failed") || lower.includes("inconclusive")) {
    cls = "bg-[#EF4444]/15 text-[#DC2626] border-[#EF4444]/30";
  }
  return (
    <span className={cn("inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium", cls)}>
      {status}
    </span>
  );
};

export const PreliminaryNoticeBanner: React.FC = () => (
  <div className="rounded-lg border border-[#F59E0B]/30 bg-[#F59E0B]/10 px-4 py-2.5 text-xs text-[#92400E] flex items-center justify-between gap-3">
    <span>
      <strong>Forensic Screening Notice:</strong> D-SCAN is a preliminary field screening instrument. AI predictions never constitute final forensic identification and require accredited laboratory confirmation.
    </span>
  </div>
);
