import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** 合并 Tailwind CSS 类名并自动解决冲突 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** 校验合法的十进制正整数 StringID，严禁将其转为 JS Number */
export function isValidStringID(id: string | null | undefined): id is string {
  return typeof id === "string" && /^[1-9][0-9]*$/.test(id);
}

/** 生成标准 UUID v4（用于评论 clientRequestId 与发帖 X-Idempotency-Key） */
export function generateUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
}

/** 生成 Feed 刷屏会话 ID（上限 64 字符） */
export function generateFeedSessionId(prefix = "sess"): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.slice(0, 64);
}

/** 将 Unix 秒或 ISO 时间字符串格式化为中文相对时间 */
export function formatRelativeTime(input: number | string | null | undefined): string {
  if (input === null || input === undefined || input === "") {
    return "";
  }
  const timestampMs =
    typeof input === "number"
      ? input > 1e12
        ? input
        : input * 1000
      : Date.parse(input);
  if (Number.isNaN(timestampMs)) {
    return typeof input === "string" ? input : "";
  }
  const diffSec = Math.floor((Date.now() - timestampMs) / 1000);
  if (diffSec < 60) {
    return "刚刚";
  }
  if (diffSec < 3600) {
    return `${Math.floor(diffSec / 60)} 分钟前`;
  }
  if (diffSec < 86400) {
    return `${Math.floor(diffSec / 3600)} 小时前`;
  }
  if (diffSec < 259200) {
    return `${Math.floor(diffSec / 86400)} 天前`;
  }
  const d = new Date(timestampMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** 格式化点赞/阅读等计数（大数自动缩写） */
export function formatCompactCount(count: number | string | null | undefined): string {
  if (count === null || count === undefined) {
    return "0";
  }
  if (typeof count === "string") {
    return count;
  }
  if (count < 10000) {
    return String(Math.max(0, count));
  }
  if (count < 100000) {
    return `${(count / 10000).toFixed(1).replace(/\.0$/, "")}w`;
  }
  return "10w+";
}

/** 将视频秒数格式化为 mm:ss 或 hh:mm:ss */
export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds || seconds <= 0) {
    return "00:00";
  }
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (v: number) => String(v).padStart(2, "0");
  if (h > 0) {
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }
  return `${pad(m)}:${pad(s)}`;
}

/** 获取用户角色中文展示标签 */
export function getRoleLabel(role?: string | null): string {
  switch (role) {
    case "admin":
      return "管理员";
    case "creator":
      return "创作者";
    case "user":
      return "成员";
    default:
      return "访客";
  }
}

/** 提取头像降级字符（取昵称末尾 1~2 字或首字母） */
export function getAvatarFallback(name?: string | null): string {
  const trimmed = (name ?? "").trim();
  if (!trimmed) {
    return "友";
  }
  const chars = Array.from(trimmed);
  if (/^[a-zA-Z0-9_.-]+$/.test(trimmed)) {
    return chars.slice(0, 2).join("").toUpperCase();
  }
  return chars.length <= 2 ? trimmed : chars.slice(-2).join("");
}
