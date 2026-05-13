import type { CSSProperties } from "react";
import type { FeedCard, PostDetailVO, StringID } from "@/types";
import { formatRelativeTime } from "@/lib/utils";

/** 轻便签引用条预设渐变色板 */
export interface TextCoverPreset {
  gradient: string;
  textColor: string;
  subtleColor: string;
}

const TEXT_COVER_PRESETS: TextCoverPreset[] = [
  {
    gradient: "linear-gradient(135deg, #E8F3EC 0%, #E7EFFA 100%)",
    textColor: "#0F1419",
    subtleColor: "#536471",
  },
  {
    gradient: "linear-gradient(135deg, #FEF2E8 0%, #FBEAE5 100%)",
    textColor: "#0F1419",
    subtleColor: "#536471",
  },
  {
    gradient: "linear-gradient(135deg, #EAF1FD 0%, #EFF0FC 100%)",
    textColor: "#0F1419",
    subtleColor: "#536471",
  },
  {
    gradient: "linear-gradient(135deg, #FDECEF 0%, #FCF0EA 100%)",
    textColor: "#0F1419",
    subtleColor: "#536471",
  },
  {
    gradient: "linear-gradient(135deg, #F2F3EA 0%, #EAF1EC 100%)",
    textColor: "#0F1419",
    subtleColor: "#536471",
  },
];

/** 基于字符串 ID 计算稳定哈希索引 */
function hashStringIndex(seed: string, length: number): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return hash % length;
}

/** 计算 HEX 颜色的相对亮度（0~255），自动决策文字深浅对比色 */
function isDarkHexColor(hex: string): boolean {
  const clean = hex.replace("#", "").trim();
  const normalized =
    clean.length === 3
      ? clean
          .split("")
          .map((ch) => `${ch}${ch}`)
          .join("")
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return false;
  }
  const r = Number.parseInt(normalized.slice(0, 2), 16);
  const g = Number.parseInt(normalized.slice(2, 4), 16);
  const b = Number.parseInt(normalized.slice(4, 6), 16);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  return luminance < 145;
}

/** 校验 URL 是否为真实可渲染的图片/视频资源地址（过滤 text:// 等纯文字占位标识） */
export function isRenderableMediaUrl(url: string | null | undefined): url is string {
  const trimmed = (url ?? "").trim();
  if (!trimmed) {
    return false;
  }
  if (trimmed.startsWith("text://")) {
    return false;
  }
  return (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("data:image/")
  );
}

/** 判断用户是否明确配置了非空背景色（用于纯文字动态按需渲染轻便签引用条） */
export function hasExplicitBackgroundColor(
  bgColor: string | null | undefined,
): boolean {
  const raw = (bgColor ?? "").trim();
  if (!raw) {
    return false;
  }
  return (
    raw.includes("gradient(") ||
    raw.includes(",") ||
    /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw)
  );
}

/** 根据后端下发的 cover_background_color 与帖子 ID 解析轻便签背景样式 */
export function resolveTextCoverStyle(
  bgColor: string | null | undefined,
  seedId: StringID,
): { style: CSSProperties; textColor: string; subtleColor: string } {
  const raw = (bgColor ?? "").trim();

  if (raw) {
    if (raw.includes("gradient(")) {
      return {
        style: { backgroundImage: raw },
        textColor: "#0F1419",
        subtleColor: "#536471",
      };
    }

    if (raw.includes(",")) {
      const colors = raw
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
      if (colors.length >= 2) {
        const dark = colors[0].startsWith("#") && isDarkHexColor(colors[0]);
        return {
          style: {
            backgroundImage: `linear-gradient(135deg, ${colors[0]} 0%, ${colors[1]} 100%)`,
          },
          textColor: dark ? "#FFFFFF" : "#0F1419",
          subtleColor: dark ? "rgba(255,255,255,0.84)" : "#536471",
        };
      }
    }

    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw)) {
      const dark = isDarkHexColor(raw);
      return {
        style: {
          backgroundColor: raw,
          backgroundImage: dark
            ? "linear-gradient(135deg, rgba(255,255,255,0.08) 0%, rgba(15,20,25,0.14) 100%)"
            : "linear-gradient(135deg, rgba(255,255,255,0.38) 0%, rgba(15,20,25,0.03) 100%)",
        },
        textColor: dark ? "#FFFFFF" : "#0F1419",
        subtleColor: dark ? "rgba(255,255,255,0.84)" : "#536471",
      };
    }
  }

  const preset =
    TEXT_COVER_PRESETS[
      hashStringIndex(seedId || "0", TEXT_COVER_PRESETS.length)
    ];
  return {
    style: { backgroundImage: preset.gradient },
    textColor: preset.textColor,
    subtleColor: preset.subtleColor,
  };
}

/** 提取帖子主键 StringID（后端详情/点赞/评论/埋点统一以记录主键 id 为准，缺省回退 post_id） */
export function resolveCardPostId(
  card: Pick<FeedCard, "id" | "post_id">,
): StringID {
  return card.id && card.id !== "0" ? card.id : card.post_id;
}

/** 解析 Feed 卡片的封面图片 URL */
export function resolveCardCoverImage(card: FeedCard): string | null {
  if (isRenderableMediaUrl(card.cover_image_url)) {
    return card.cover_image_url.trim();
  }
  if (card.images && card.images.length > 0 && isRenderableMediaUrl(card.images[0])) {
    return card.images[0].trim();
  }
  return null;
}

/**
 * 提取 Feed 卡片的真实配图列表：
 * - 视频帖不作为图片网格渲染
 * - 纯文字帖（post_type=2）过滤掉网关附带在首位的封面占位图，确保纯文字动态干净呈现
 * - 图文帖优先取 images 数组，缺省回退 cover_image_url
 */
export function extractCardImages(card: FeedCard): string[] {
  if (card.post_type === 3 || card.cover_type === 3) {
    return [];
  }

  const urls: string[] = [];
  const seen = new Set<string>();
  const push = (url?: string | null) => {
    if (!isRenderableMediaUrl(url)) {
      return;
    }
    const trimmed = url.trim();
    if (seen.has(trimmed)) {
      return;
    }
    seen.add(trimmed);
    urls.push(trimmed);
  };

  const isTextPost = card.post_type === 2 || card.cover_type === 2;
  const coverToSkip =
    isTextPost && card.cover_image_url ? card.cover_image_url.trim() : "";

  if (Array.isArray(card.images)) {
    for (const img of card.images) {
      const trimmed = (img ?? "").trim();
      if (isTextPost && coverToSkip && trimmed === coverToSkip) {
        continue;
      }
      push(trimmed);
    }
  }

  // 图文帖无 images 时回退真实封面图；纯文字帖不回退假封面图
  if (urls.length === 0 && !isTextPost) {
    push(card.cover_image_url);
  }

  return urls;
}

/** 提取 Feed 卡片的视频信息 */
export function extractCardVideo(card: FeedCard): {
  videoUrl: string | null;
  posterUrl: string | null;
  duration: number | undefined;
} {
  const isVideo =
    card.post_type === 3 ||
    card.cover_type === 3 ||
    isRenderableMediaUrl(card.video_url);
  if (!isVideo) {
    return { videoUrl: null, posterUrl: null, duration: undefined };
  }
  return {
    videoUrl: isRenderableMediaUrl(card.video_url)
      ? card.video_url.trim()
      : null,
    posterUrl: isRenderableMediaUrl(card.cover_image_url)
      ? card.cover_image_url.trim()
      : null,
    duration: card.video_duration,
  };
}

/** 判断标题是否应单独展示（若标题与正文开头重复则隐藏标题，避免时间流重复啰嗦） */
export function shouldShowSeparateTitle(
  title: string | null | undefined,
  content: string | null | undefined,
): boolean {
  const cleanTitle = (title ?? "").trim();
  const cleanContent = (content ?? "").trim();
  if (!cleanTitle) {
    return false;
  }
  if (!cleanContent) {
    return false;
  }

  const normalize = (s: string) =>
    s
      .replace(/\s+/g, "")
      .replace(/[。！？….,!?;；:：]+$/g, "")
      .toLowerCase();

  const normTitle = normalize(cleanTitle);
  const normContent = normalize(cleanContent);
  if (!normTitle || !normContent) {
    return false;
  }
  // 若正文开头直接包含完整标题（例如快捷发帖自动截取的首句），不重复渲染标题
  if (normContent.startsWith(normTitle) || normTitle.startsWith(normContent)) {
    return false;
  }
  return true;
}

/** 从正文首句自动提取简短标题（用于快捷发帖框未填写可选短标题时满足后端契约） */
export function deriveAutoTitleFromContent(content: string): string {
  const cleaned = content
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .find(Boolean);
  if (!cleaned) {
    return "分享动态";
  }
  // 优先截取第一个自然句，上限 32 字
  const firstSentence = cleaned.split(/[。！？!?]/)[0]?.trim() || cleaned;
  const chars = Array.from(firstSentence);
  if (chars.length <= 32) {
    return firstSentence;
  }
  return `${chars.slice(0, 30).join("")}…`;
}

/** 解析 Feed 卡片或详情页的作者展示信息（严格兼容匿名脱敏） */
export function resolvePostAuthorInfo(
  post: Partial<
    Pick<
      FeedCard,
      | "anonymousEnabled"
      | "author"
      | "source_name"
      | "source_author"
      | "source_author_name"
      | "source_avatar"
      | "source_author_avatar"
      | "source_space_name"
      | "source_space"
      | "space_name"
    >
  >,
): {
  displayName: string;
  avatarUrl: string;
  spaceName: string;
  isAnonymous: boolean;
} {
  const isAnonymous = Boolean(post.anonymousEnabled);
  if (isAnonymous) {
    return {
      displayName: post.author?.displayName?.trim() || "匿名用户",
      avatarUrl: "",
      spaceName: "",
      isAnonymous: true,
    };
  }
  const displayName =
    post.author?.displayName?.trim() ||
    post.source_name?.trim() ||
    post.source_author_name?.trim() ||
    post.source_author?.trim() ||
    "社区成员";
  const avatarUrl =
    post.author?.avatar?.trim() ||
    post.source_avatar?.trim() ||
    post.source_author_avatar?.trim() ||
    "";
  const spaceName =
    post.source_space_name?.trim() ||
    post.source_space?.trim() ||
    post.space_name?.trim() ||
    "";
  return {
    displayName,
    avatarUrl,
    spaceName,
    isAnonymous: false,
  };
}

/** 解析卡片相对时间显示文案 */
export function resolveCardTimeText(card: FeedCard): string {
  if (card.published_at_display && card.published_at_display.trim()) {
    return card.published_at_display.trim();
  }
  return formatRelativeTime(card.created_at);
}

/** 将帖子详情的 Unix 秒时间戳格式化为完整日期时间（如 2026-12-19 14:20） */
export function formatDetailDateTime(
  unixSeconds: number | null | undefined,
): string {
  if (!unixSeconds || unixSeconds <= 0) {
    return "";
  }
  const ms = unixSeconds > 1e12 ? unixSeconds : unixSeconds * 1000;
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) {
    return "";
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 提取帖子详情中的全部真实图片 URL（按媒体列表去重，纯文字帖不回退假封面图） */
export function extractDetailImages(post: PostDetailVO): string[] {
  if (post.post_type === 3 || post.cover_type === 3) {
    return [];
  }

  const urls: string[] = [];
  const seen = new Set<string>();
  const push = (url?: string | null) => {
    if (!isRenderableMediaUrl(url)) {
      return;
    }
    const trimmed = url.trim();
    if (seen.has(trimmed)) {
      return;
    }
    seen.add(trimmed);
    urls.push(trimmed);
  };

  if (Array.isArray(post.media)) {
    for (const item of post.media) {
      if (item && item.type === 1 && item.url) {
        push(item.url);
      }
    }
  }
  // 图文帖无 media 数组时兜底回退真实封面图；纯文字帖绝不贴假封面图
  if (urls.length === 0 && post.post_type !== 2 && post.cover_type !== 2) {
    push(post.cover_image_url);
    push(post.cover_url);
  }
  return urls;
}

/** 提取帖子详情中的视频地址与封面海报 */
export function extractDetailVideo(post: PostDetailVO): {
  videoUrl: string | null;
  posterUrl: string | null;
  duration: number | undefined;
} {
  const videoMedia = Array.isArray(post.media)
    ? post.media.find((item) => item && item.type === 2 && item.url)
    : undefined;
  const videoUrl = isRenderableMediaUrl(post.video_url)
    ? post.video_url.trim()
    : isRenderableMediaUrl(videoMedia?.url)
      ? videoMedia!.url.trim()
      : null;
  const posterUrl = isRenderableMediaUrl(post.cover_image_url)
    ? post.cover_image_url.trim()
    : isRenderableMediaUrl(post.cover_url)
      ? post.cover_url.trim()
      : isRenderableMediaUrl(videoMedia?.cover_url)
        ? videoMedia!.cover_url!.trim()
        : null;
  return {
    videoUrl,
    posterUrl,
    duration: videoMedia?.duration,
  };
}

/** 解析点赞接口返回的 display_like_count（兼容数字与格式化字符串） */
export function parseServerLikeCount(
  value: number | string | null | undefined,
  fallback: number,
): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, value);
  }
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return Math.max(0, parsed);
    }
  }
  return Math.max(0, fallback);
}
