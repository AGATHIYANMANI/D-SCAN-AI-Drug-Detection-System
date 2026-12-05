import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDateTime(iso?: string | null, timeZone?: string): string {
  if (!iso) return "—";
  try {
    const dt = new Date(iso);
    return new Intl.DateTimeFormat("en-IN", {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: timeZone || "Asia/Kolkata",
    }).format(dt);
  } catch {
    return iso;
  }
}

export function formatDateOnly(iso?: string | null, timeZone?: string): string {
  if (!iso) return "—";
  try {
    const dt = new Date(iso);
    return new Intl.DateTimeFormat("en-IN", {
      year: "numeric",
      month: "short",
      day: "2-digit",
      timeZone: timeZone || "Asia/Kolkata",
    }).format(dt);
  } catch {
    return iso;
  }
}

export function truncateHash(hash?: string | null, chars = 16): string {
  if (!hash) return "—";
  if (hash.length <= chars * 2) return hash;
  return `${hash.slice(0, chars)}…${hash.slice(-8)}`;
}
