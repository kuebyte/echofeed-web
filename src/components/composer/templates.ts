import type { PostType } from "@/types";

/** 预设纯文字模板色卡定义（背景色严格遵守后端 7 位 #RRGGBB 校验规范） */
export interface PresetTemplateCard {
  id: string;
  name: string;
  subtitle: string;
  /** 传给后端的 7 位 Hex 色值 */
  hexColor: string;
  /** 前端渲染用的克制素色背景 */
  gradientCss: string;
  /** 卡片主文字颜色 */
  textColor: string;
  /** 卡片副文字颜色 */
  mutedTextColor: string;
  /** 卡片边框色 */
  borderColor: string;
  /** 装饰线条颜色 */
  lineColor: string;
}

/** 4 套 V2 极简纸感素色预设模板（克制耐看，无花哨渐变） */
export const PRESET_TEMPLATE_CARDS: PresetTemplateCard[] = [
  {
    id: "tpl_minimal_indigo",
    name: "墨炭深色",
    subtitle: "沉稳深炭底",
    hexColor: "#18181B",
    gradientCss: "#18181B",
    textColor: "#FFFFFF",
    mutedTextColor: "rgba(255, 255, 255, 0.72)",
    borderColor: "#27272A",
    lineColor: "rgba(255, 255, 255, 0.22)",
  },
  {
    id: "tpl_warm_cream",
    name: "暖调素纸",
    subtitle: "柔和阅读纸感",
    hexColor: "#FAF6F0",
    gradientCss: "#FAF6F0",
    textColor: "#1F2937",
    mutedTextColor: "rgba(31, 41, 55, 0.65)",
    borderColor: "#EDE5D8",
    lineColor: "rgba(120, 100, 72, 0.2)",
  },
  {
    id: "tpl_sage_note",
    name: "清浅青灰",
    subtitle: "舒缓浅绿灰",
    hexColor: "#F0F5F1",
    gradientCss: "#F0F5F1",
    textColor: "#1E3A2F",
    mutedTextColor: "rgba(30, 58, 47, 0.66)",
    borderColor: "#DCE7DF",
    lineColor: "rgba(30, 58, 47, 0.18)",
  },
  {
    id: "tpl_coral_highlight",
    name: "雾感晴蓝",
    subtitle: "清透冷灰蓝",
    hexColor: "#EFF4FA",
    gradientCss: "#EFF4FA",
    textColor: "#1E293B",
    mutedTextColor: "rgba(30, 41, 59, 0.66)",
    borderColor: "#DCE6F2",
    lineColor: "rgba(37, 99, 235, 0.2)",
  },
];

/** 合法 7 位 Hex 颜色校验（对齐后端 ValidateCoverBackgroundColor） */
export function isValidHexColor(value?: string | null): boolean {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value);
}

/** 校验是否为可渲染的真实 HTTP(S) 图片地址（排除 text://plain 等协议占位符） */
export function isHttpImageUrl(url?: string | null): url is string {
  return typeof url === "string" && /^https?:\/\//i.test(url.trim());
}

/** 根据模板 ID 或十六进制颜色匹配预设样式 */
export function findPresetTemplate(
  templateId?: string | null,
  hexColor?: string | null,
): PresetTemplateCard | undefined {
  if (templateId) {
    const byId = PRESET_TEMPLATE_CARDS.find((item) => item.id === templateId);
    if (byId) {
      return byId;
    }
  }
  if (hexColor) {
    const upper = hexColor.toUpperCase();
    const byColor = PRESET_TEMPLATE_CARDS.find(
      (item) => item.hexColor.toUpperCase() === upper,
    );
    if (byColor) {
      return byColor;
    }
  }
  return undefined;
}

/** 将 Unix 秒时间戳转为 <input type="datetime-local"> 所需的本地时间字符串（YYYY-MM-DDTHH:mm） */
export function unixSecondsToDateTimeLocal(seconds: number): string {
  const date = new Date(seconds * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 将 <input type="datetime-local"> 字符串解析为 Unix 秒（解析失败返回 null） */
export function dateTimeLocalToUnixSeconds(value: string): number | null {
  if (!value.trim()) {
    return null;
  }
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) {
    return null;
  }
  return Math.floor(ms / 1000);
}

/** 获取默认的定时发布时间（当前时间延后 1 小时并取整至整分钟） */
export function getDefaultScheduledDateTimeLocal(): string {
  const targetMs = Date.now() + 60 * 60 * 1000;
  return unixSecondsToDateTimeLocal(Math.floor(targetMs / 1000));
}

/** 将 datetime-local 字符串格式化为按钮与预览展示文案（例如 2026-12-19 20:00 与 20:00） */
export function formatScheduledLabel(value: string): {
  full: string;
  timeOnly: string;
} {
  if (!value || !value.includes("T")) {
    return { full: "未选择时间", timeOnly: "--:--" };
  }
  const [datePart, timePart] = value.split("T");
  const hhmm = timePart.slice(0, 5);
  return {
    full: `${datePart} ${hhmm}`,
    timeOnly: hhmm,
  };
}

/** 读取本地视频文件时长（秒），并尝试截取首帧作为自动封面 JPEG 文件 */
export function extractVideoMetadata(file: File): Promise<{
  duration: number;
  width: number;
  height: number;
  posterFile: File | null;
}> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const finish = (result: {
      duration: number;
      width: number;
      height: number;
      posterFile: File | null;
    }) => {
      if (settled) {
        return;
      }
      settled = true;
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };

    const timer = window.setTimeout(() => {
      finish({ duration: 0, width: 0, height: 0, posterFile: null });
    }, 6000);

    video.onerror = () => {
      window.clearTimeout(timer);
      finish({ duration: 0, width: 0, height: 0, posterFile: null });
    };

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration)
        ? Math.max(0, Math.round(video.duration))
        : 0;
      const width = video.videoWidth || 0;
      const height = video.videoHeight || 0;

      // 尝试跳转至 0.2s 截取首帧画面，若不支持则直接返回时长
      const captureTime = duration > 1 ? 0.2 : 0;
      video.onseeked = () => {
        window.clearTimeout(timer);
        try {
          if (width > 0 && height > 0) {
            const maxW = 960;
            const scale = width > maxW ? maxW / width : 1;
            const canvas = document.createElement("canvas");
            canvas.width = Math.round(width * scale);
            canvas.height = Math.round(height * scale);
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              canvas.toBlob(
                (blob) => {
                  const posterFile = blob
                    ? new File([blob], `video-cover-${Date.now()}.jpg`, {
                        type: "image/jpeg",
                      })
                    : null;
                  finish({ duration, width, height, posterFile });
                },
                "image/jpeg",
                0.86,
              );
              return;
            }
          }
        } catch {
          // 跨域或解码受限时降级为不自动生成封面
        }
        finish({ duration, width, height, posterFile: null });
      };

      try {
        video.currentTime = captureTime;
      } catch {
        window.clearTimeout(timer);
        finish({ duration, width, height, posterFile: null });
      }
    };

    video.src = objectUrl;
  });
}

/** 将纯文字素色卡片合成为轻量 PNG 文件，便于未绑定运营图模板时自动上传生成合规 cover_url */
export function renderTextCardCoverFile(options: {
  title: string;
  subtitle?: string;
  preset: PresetTemplateCard;
}): Promise<File | null> {
  return new Promise((resolve) => {
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 960;
      canvas.height = 720;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(null);
        return;
      }

      // 纯净素色纸面底色
      ctx.fillStyle = options.preset.hexColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // 顶部极简标识
      ctx.fillStyle = options.preset.mutedTextColor;
      ctx.font = '600 24px "PingFang SC", "Noto Sans SC", Inter, sans-serif';
      ctx.fillText("EchoFeed", 72, 108);

      // 自动换行绘制标题
      const displayTitle = options.title.trim() || "分享此刻的想法与记录";
      ctx.fillStyle = options.preset.textColor;
      ctx.font = '700 50px "PingFang SC", "Noto Sans SC", Inter, sans-serif';
      const maxWidth = canvas.width - 144;
      const chars = Array.from(displayTitle);
      const lines: string[] = [];
      let current = "";
      for (const ch of chars) {
        const test = current + ch;
        if (ctx.measureText(test).width > maxWidth && current) {
          lines.push(current);
          current = ch;
          if (lines.length >= 4) {
            break;
          }
        } else {
          current = test;
        }
      }
      if (current && lines.length < 4) {
        lines.push(current);
      }

      let y = 252;
      for (const line of lines) {
        ctx.fillText(line, 72, y);
        y += 74;
      }

      // 副标题摘录
      if (options.subtitle?.trim()) {
        ctx.fillStyle = options.preset.mutedTextColor;
        ctx.font = '400 26px "PingFang SC", "Noto Sans SC", Inter, sans-serif';
        ctx.fillText(
          options.subtitle.trim().slice(0, 42),
          72,
          Math.min(y + 24, 620),
        );
      }

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(null);
            return;
          }
          resolve(
            new File([blob], `text-cover-${Date.now()}.png`, {
              type: "image/png",
            }),
          );
        },
        "image/png",
        0.92,
      );
    } catch {
      resolve(null);
    }
  });
}

/** 帖子形态中文名称 */
export const POST_TYPE_LABELS: Record<PostType, string> = {
  1: "图文帖",
  2: "纯文字模板卡",
  3: "视频帖",
};
