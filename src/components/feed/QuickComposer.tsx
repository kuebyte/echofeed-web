import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  Clock,
  Film,
  Hash,
  Image as ImageIcon,
  Loader2,
  Type,
  UserRound,
  VenetianMask,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type {
  CommunityScene,
  CreatePostRequest,
  MediaItem,
  StringID,
  TagNameItem,
} from "@/types";
import { ApiError, createPost, uploadFile } from "@/api";
import {
  cn,
  formatDuration,
  getAvatarFallback,
  isValidStringID,
} from "@/lib/utils";
import { useAuthStore, useSpaceStore } from "@/stores";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui";
import { deriveAutoTitleFromContent } from "./coverStyles";

export interface QuickComposerProps {
  /** 当前所在频道（自动决定默认投放 target_audience） */
  scene: CommunityScene;
  /** 可选顶层话题标签列表 */
  tags: TagNameItem[];
  /** 发布成功回调：由 FeedPage 刷新时间流并立即呈现新动态 */
  onPublished: () => void;
}

interface QuickImageItem {
  id: string;
  previewUrl: string;
  url: string;
  status: "uploading" | "done" | "error";
  progress: number;
}

interface QuickVideoItem {
  fileName: string;
  url: string;
  coverUrl: string;
  duration: number;
  uploading: boolean;
  progress: number;
}

const MAX_IMAGES = 9;
const MAX_TAGS = 3;
const MAX_IMAGE_MB = 20;
const MAX_VIDEO_MB = 200;
const TITLE_MAX_LEN = 50;
const CONTENT_MAX_LEN = 1000;

/** 按 Unicode 字符（rune）长度安全截断字符串，严格对齐后端长度校验 */
function clampRuneLength(text: string, maxLen: number): string {
  const chars = Array.from(text);
  return chars.length <= maxLen ? text : chars.slice(0, maxLen).join("");
}

/** 解析本地视频时长并尝试抽取首帧图片文件（用于视频封面直传） */
function extractQuickVideoMeta(
  file: File,
): Promise<{ duration: number; posterFile: File | null }> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const videoEl = document.createElement("video");
    videoEl.preload = "metadata";
    videoEl.muted = true;
    videoEl.playsInline = true;

    let settled = false;
    const finish = (duration: number, posterFile: File | null) => {
      if (settled) {
        return;
      }
      settled = true;
      URL.revokeObjectURL(objectUrl);
      resolve({ duration, posterFile });
    };

    const timer = window.setTimeout(() => finish(0, null), 6000);

    videoEl.onerror = () => {
      window.clearTimeout(timer);
      finish(0, null);
    };

    videoEl.onloadedmetadata = () => {
      const duration = Number.isFinite(videoEl.duration)
        ? Math.max(1, Math.round(videoEl.duration))
        : 0;
      const targetTime = Math.min(0.4, Math.max(0, (videoEl.duration || 0) * 0.1));
      try {
        videoEl.currentTime = targetTime;
      } catch {
        window.clearTimeout(timer);
        finish(duration, null);
      }
    };

    videoEl.onseeked = () => {
      window.clearTimeout(timer);
      const duration = Number.isFinite(videoEl.duration)
        ? Math.max(1, Math.round(videoEl.duration))
        : 0;
      try {
        const w = videoEl.videoWidth || 1280;
        const h = videoEl.videoHeight || 720;
        const scale = Math.min(1, 960 / Math.max(w, h));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(320, Math.round(w * scale));
        canvas.height = Math.max(180, Math.round(h * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          finish(duration, null);
          return;
        }
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              finish(duration, null);
              return;
            }
            const poster = new File([blob], `video-poster-${Date.now()}.jpg`, {
              type: "image/jpeg",
            });
            finish(duration, poster);
          },
          "image/jpeg",
          0.85,
        );
      } catch {
        finish(duration, null);
      }
    };

    videoEl.src = objectUrl;
  });
}

/** 生成简洁深色视频兜底海报图（当浏览器无法解码视频首帧时满足后端视频封面必填校验） */
function buildFallbackVideoPosterFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 540;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      resolve(null);
      return;
    }
    const grad = ctx.createLinearGradient(0, 0, 960, 540);
    grad.addColorStop(0, "#111827");
    grad.addColorStop(1, "#1F2937");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 960, 540);
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    ctx.beginPath();
    ctx.moveTo(455, 232);
    ctx.lineTo(455, 308);
    ctx.lineTo(520, 270);
    ctx.closePath();
    ctx.fill();
    canvas.toBlob(
      (blob) => {
        resolve(
          blob
            ? new File([blob], `video-cover-${Date.now()}.jpg`, {
                type: "image/jpeg",
              })
            : null,
        );
      },
      "image/jpeg",
      0.86,
    );
  });
}

/**
 * V2 时间流顶部内置「微博式快捷发帖框」：
 * - 自适应高度无框输入 + 可选短标题（未填自动截取正文首句）
 * - 支持多图直传 MinIO（带进度条与缩略图预览）、视频直传 MinIO、话题标签选择、匿名发布切换
 * - 点击时钟图标无缝前往 /compose 使用定时发布与完整长文创作台
 */
export function QuickComposer({
  scene,
  tags,
  onPublished,
}: QuickComposerProps) {
  const navigate = useNavigate();
  const { user, isAuthenticated, requireAuth } = useAuthStore();
  const { currentSpaceId } = useSpaceStore();

  const [content, setContent] = useState("");
  const [showTitleInput, setShowTitleInput] = useState(false);
  const [title, setTitle] = useState("");
  const [images, setImages] = useState<QuickImageItem[]>([]);
  const [video, setVideo] = useState<QuickVideoItem | null>(null);
  const [selectedTagIds, setSelectedTagIds] = useState<StringID[]>([]);
  const [anonymousEnabled, setAnonymousEnabled] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [tagPopoverOpen, setTagPopoverOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  // 根据输入行数自动调整输入框高度
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = "auto";
    el.style.height = `${Math.max(52, Math.min(el.scrollHeight, 240))}px`;
  }, [content]);

  const isUploadingMedia =
    images.some((item) => item.status === "uploading") ||
    Boolean(video?.uploading);

  const canSubmit =
    !submitting &&
    !isUploadingMedia &&
    (content.trim().length > 0 ||
      images.some((i) => i.status === "done") ||
      Boolean(video?.url));

  const displayName = user?.nickname || user?.username || "";

  /** 选择多图并直传 MinIO */
  const handleSelectImages = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) {
      return;
    }
    if (!requireAuth("登录后即可上传图片并发布动态")) {
      return;
    }
    if (video) {
      toast.info("当前已添加视频，移除视频后可切换为图片动态");
      return;
    }

    const files = Array.from(fileList).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) {
      toast.error("请选择 JPG、PNG 或 WebP 格式的图片");
      return;
    }

    const remain = MAX_IMAGES - images.length;
    if (remain <= 0) {
      toast.info(`最多支持添加 ${MAX_IMAGES} 张图片`);
      return;
    }
    const accepted = files.slice(0, remain);
    if (files.length > remain) {
      toast.info(`已超出上限，本次仅添加前 ${remain} 张图片`);
    }

    for (const file of accepted) {
      if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
        toast.error(`图片「${file.name}」超过 ${MAX_IMAGE_MB}MB 限制`);
        continue;
      }

      const itemId = `qimg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const previewUrl = URL.createObjectURL(file);

      setImages((prev) => [
        ...prev,
        { id: itemId, previewUrl, url: "", status: "uploading", progress: 8 },
      ]);

      try {
        const res = await uploadFile(file, "community_post", {
          onProgress: ({ percent }) => {
            setImages((prev) =>
              prev.map((item) =>
                item.id === itemId
                  ? { ...item, progress: Math.max(8, percent) }
                  : item,
              ),
            );
          },
        });
        setImages((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? { ...item, url: res.public_url, status: "done", progress: 100 }
              : item,
          ),
        );
      } catch (err) {
        setImages((prev) =>
          prev.map((item) =>
            item.id === itemId ? { ...item, status: "error" } : item,
          ),
        );
        toast.error(
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : `上传「${file.name}」失败`,
        );
      }
    }
  };

  /** 移除已选图片 */
  const handleRemoveImage = (itemId: string) => {
    setImages((prev) => {
      const target = prev.find((item) => item.id === itemId);
      if (target?.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((item) => item.id !== itemId);
    });
  };

  /** 选择视频并直传 MinIO（同步抽帧上传视频封面） */
  const handleSelectVideo = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file) {
      return;
    }
    if (!requireAuth("登录后即可上传视频并发布动态")) {
      return;
    }
    if (images.length > 0) {
      toast.info("当前已添加图片，移除图片后可切换为视频动态");
      return;
    }
    if (!file.type.startsWith("video/")) {
      toast.error("请选择 MP4 或 WebM 格式的视频文件");
      return;
    }
    if (file.size > MAX_VIDEO_MB * 1024 * 1024) {
      toast.error(`视频大小不能超过 ${MAX_VIDEO_MB}MB`);
      return;
    }

    setVideo({
      fileName: file.name,
      url: "",
      coverUrl: "",
      duration: 0,
      uploading: true,
      progress: 5,
    });

    const metaPromise = extractQuickVideoMeta(file);

    try {
      const uploadedVideo = await uploadFile(file, "community_post", {
        onProgress: ({ percent }) => {
          setVideo((prev) =>
            prev ? { ...prev, progress: Math.max(5, Math.min(92, percent)) } : prev,
          );
        },
      });

      const meta = await metaPromise;
      const posterFile =
        meta.posterFile ?? (await buildFallbackVideoPosterFile());
      let coverUrl = "";
      if (posterFile) {
        const uploadedCover = await uploadFile(posterFile, "community_post");
        coverUrl = uploadedCover.public_url;
      }

      setVideo({
        fileName: file.name,
        url: uploadedVideo.public_url,
        coverUrl,
        duration: meta.duration,
        uploading: false,
        progress: 100,
      });
      toast.success(
        meta.duration > 0
          ? `视频已上传（${formatDuration(meta.duration)}）`
          : "视频已上传",
      );
    } catch (err) {
      setVideo(null);
      toast.error(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "视频上传失败，请重试",
      );
    }
  };

  /** 切换话题标签（单条动态上限 3 个，严格对齐后端规则） */
  const handleToggleTag = (tagId: StringID) => {
    setSelectedTagIds((prev) => {
      if (prev.includes(tagId)) {
        return prev.filter((id) => id !== tagId);
      }
      if (prev.length >= MAX_TAGS) {
        toast.info(`单条动态最多选择 ${MAX_TAGS} 个话题`);
        return prev;
      }
      return [...prev, tagId];
    });
  };

  /** 提交快捷动态 */
  const handleSubmit = async () => {
    if (!requireAuth("登录后即可发布动态")) {
      return;
    }
    if (isUploadingMedia) {
      toast.info("媒体正在上传，请稍候完成后发布");
      return;
    }

    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    const readyImageUrls = images
      .filter((item) => item.status === "done" && Boolean(item.url))
      .map((item) => item.url);

    if (!trimmedContent && readyImageUrls.length === 0 && !video?.url) {
      toast.error("写点什么或添加图片/视频再发布吧");
      return;
    }
    if (Array.from(trimmedTitle).length > TITLE_MAX_LEN) {
      toast.error(`短标题不能超过 ${TITLE_MAX_LEN} 字`);
      return;
    }
    if (Array.from(trimmedContent).length > CONTENT_MAX_LEN) {
      toast.error(`动态正文不能超过 ${CONTENT_MAX_LEN} 字`);
      return;
    }

    const resolvedTitle = clampRuneLength(
      trimmedTitle ||
        (trimmedContent
          ? deriveAutoTitleFromContent(trimmedContent)
          : video?.url
            ? "分享一段视频"
            : "分享图片动态"),
      TITLE_MAX_LEN,
    );
    const resolvedContent = clampRuneLength(
      trimmedContent || resolvedTitle,
      CONTENT_MAX_LEN,
    );
    const targetAudience = scene === "featured" ? [1, 2] : [1];

    let payload: CreatePostRequest;

    if (video?.url) {
      const videoCover = video.coverUrl || "text://video-poster";
      const media: MediaItem[] = [
        {
          url: video.url,
          type: 2,
          duration: video.duration > 0 ? video.duration : undefined,
          cover_url: videoCover,
        },
      ];
      payload = {
        title: resolvedTitle,
        content: resolvedContent,
        post_type: 3,
        cover_type: 3,
        cover_ratio: 1,
        cover_url: videoCover,
        cover_image_url: video.coverUrl || undefined,
        video_url: video.url,
        video_duration: video.duration > 0 ? video.duration : undefined,
        media,
        tag_ids: selectedTagIds,
        target_audience: targetAudience,
        comments_enabled: true,
        anonymous_enabled: anonymousEnabled,
        space_id:
          currentSpaceId && isValidStringID(currentSpaceId)
            ? currentSpaceId
            : undefined,
        publish_mode: "immediate",
      };
    } else if (readyImageUrls.length > 0) {
      payload = {
        title: resolvedTitle,
        content: resolvedContent,
        post_type: 1,
        cover_type: 1,
        cover_ratio: 1,
        cover_url: readyImageUrls[0],
        cover_image_url: readyImageUrls[0],
        image_urls: readyImageUrls,
        tag_ids: selectedTagIds,
        target_audience: targetAudience,
        comments_enabled: true,
        anonymous_enabled: anonymousEnabled,
        space_id:
          currentSpaceId && isValidStringID(currentSpaceId)
            ? currentSpaceId
            : undefined,
        publish_mode: "immediate",
      };
    } else {
      // 纯文字动态：传轻量协议占位值满足后端 cover_url 非空校验，前端纯文本渲染绝不贴假图
      payload = {
        title: resolvedTitle,
        content: resolvedContent,
        post_type: 2,
        cover_type: 2,
        cover_ratio: 1,
        cover_url: "text://plain",
        tag_ids: selectedTagIds,
        target_audience: targetAudience,
        comments_enabled: true,
        anonymous_enabled: anonymousEnabled,
        space_id:
          currentSpaceId && isValidStringID(currentSpaceId)
            ? currentSpaceId
            : undefined,
        publish_mode: "immediate",
      };
    }

    setSubmitting(true);
    try {
      await createPost(payload);
      // 释放本地图片预览 URL 并复位输入状态
      images.forEach((item) => {
        if (item.previewUrl.startsWith("blob:")) {
          URL.revokeObjectURL(item.previewUrl);
        }
      });
      setContent("");
      setTitle("");
      setShowTitleInput(false);
      setImages([]);
      setVideo(null);
      setSelectedTagIds([]);
      setAnonymousEnabled(false);
      toast.success("动态已发布");
      onPublished();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "发布失败，请稍后重试",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const selectedTagObjects = tags.filter((t) => selectedTagIds.includes(t.id));

  return (
    <section
      aria-label="快捷发动态"
      className="border-b border-[#EFF1F3] bg-white px-5 py-4"
    >
      <div className="flex items-start gap-3">
        {/* 左侧头像 */}
        {isAuthenticated && user ? (
          <Avatar className="mt-0.5 h-10 w-10 shrink-0 border border-[#EFF1F3]">
            {user.avatar_url ? (
              <AvatarImage src={user.avatar_url} alt={displayName} />
            ) : null}
            <AvatarFallback className="bg-[#F2F4F7] text-xs font-semibold text-[#0F1419]">
              {getAvatarFallback(displayName)}
            </AvatarFallback>
          </Avatar>
        ) : (
          <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F2F4F7] text-[#8B98A5]">
            <UserRound className="h-5 w-5" />
          </span>
        )}

        {/* 右侧隐形无框输入区与工具条 */}
        <div className="min-w-0 flex-1">
          {/* 可选短标题行（默认收起） */}
          {showTitleInput && (
            <div className="mb-1.5 flex items-center gap-2 border-b border-[#EFF1F3] pb-1.5">
              <input
                type="text"
                value={title}
                onChange={(e) =>
                  setTitle(clampRuneLength(e.target.value, TITLE_MAX_LEN))
                }
                maxLength={TITLE_MAX_LEN}
                placeholder="添加短标题（选填，最多 50 字）"
                className="w-full bg-transparent text-[15px] font-semibold text-[#0F1419] placeholder:font-normal placeholder:text-[#8B98A5] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setShowTitleInput(false);
                  setTitle("");
                }}
                aria-label="收起标题"
                className="text-[#8B98A5] transition-colors hover:text-[#0F1419]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* 自适应高度无框正文输入 */}
          <textarea
            ref={textareaRef}
            value={content}
            onChange={(e) =>
              setContent(clampRuneLength(e.target.value, CONTENT_MAX_LEN))
            }
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && canSubmit) {
                e.preventDefault();
                void handleSubmit();
              }
            }}
            placeholder="有什么新鲜事想分享？"
            maxLength={CONTENT_MAX_LEN}
            rows={2}
            className="w-full resize-none bg-transparent pt-1 text-[15.5px] leading-[1.6] text-[#0F1419] placeholder:text-[#8B98A5] focus:outline-none"
          />

          {/* 已选多图预览网格（含实时进度条） */}
          {images.length > 0 && (
            <div className="mt-2.5 grid grid-cols-3 gap-2 sm:grid-cols-4">
              {images.map((item) => (
                <div
                  key={item.id}
                  className="group relative aspect-square overflow-hidden rounded-xl border border-[#EFF1F3] bg-[#F7F8FA]"
                >
                  <img
                    src={item.previewUrl}
                    alt="待发布图片"
                    className={cn(
                      "h-full w-full object-cover transition-opacity",
                      item.status === "uploading" && "opacity-65",
                    )}
                  />
                  {item.status === "uploading" && (
                    <div className="absolute inset-x-1.5 bottom-1.5 overflow-hidden rounded-full bg-black/45 p-0.5 backdrop-blur-sm">
                      <div
                        style={{ width: `${item.progress}%` }}
                        className="h-1 rounded-full bg-white transition-all"
                      />
                    </div>
                  )}
                  {item.status === "error" && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-[11px] font-medium text-white">
                      上传失败
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveImage(item.id)}
                    aria-label="移除图片"
                    className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* 已选视频上传状态与预览条 */}
          {video && (
            <div className="mt-2.5 rounded-xl border border-[#EFF1F3] bg-[#F7F8FA] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2 text-xs text-[#0F1419]">
                  <Film className="h-4 w-4 shrink-0 text-[#2563EB]" />
                  <span className="truncate font-medium">{video.fileName}</span>
                  {video.duration > 0 && (
                    <span className="shrink-0 text-[#8B98A5] tabular-nums">
                      {formatDuration(video.duration)}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setVideo(null)}
                  aria-label="移除视频"
                  className="text-[#8B98A5] transition-colors hover:text-[#0F1419]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {video.uploading && (
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                  <div
                    style={{ width: `${video.progress}%` }}
                    className="h-full rounded-full bg-[#2563EB] transition-all"
                  />
                </div>
              )}
            </div>
          )}

          {/* 已选话题标签与匿名态轻提示 */}
          {(selectedTagObjects.length > 0 || anonymousEnabled) && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {selectedTagObjects.map((tag) => (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => handleToggleTag(tag.id)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-medium text-[#2563EB] transition-colors hover:bg-[#DBEAFE]"
                >
                  <span>#{tag.name}</span>
                  <X className="h-3 w-3" />
                </button>
              ))}
              {anonymousEnabled && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F2F4F7] px-2.5 py-0.5 text-xs font-medium text-[#536471]">
                  <VenetianMask className="h-3 w-3" />
                  <span>将以匿名身份发布</span>
                </span>
              )}
            </div>
          )}

          {/* 隐藏原生文件选择器 */}
          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleSelectImages(e.target.files);
              e.target.value = "";
            }}
          />
          <input
            ref={videoInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime"
            className="hidden"
            onChange={(e) => {
              void handleSelectVideo(e.target.files);
              e.target.value = "";
            }}
          />

          {/* 底部轻工具图标条 + 蓝色胶囊发布按钮 */}
          <div className="mt-2.5 flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="添加图片（最多 9 张）"
                aria-label="添加图片"
                disabled={Boolean(video)}
                onClick={() => {
                  if (!requireAuth("登录后即可上传图片")) {
                    return;
                  }
                  imageInputRef.current?.click();
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#2563EB] disabled:opacity-40"
              >
                <ImageIcon className="h-[18px] w-[18px]" />
              </button>

              <button
                type="button"
                title="上传视频"
                aria-label="上传视频"
                disabled={images.length > 0}
                onClick={() => {
                  if (!requireAuth("登录后即可上传视频")) {
                    return;
                  }
                  videoInputRef.current?.click();
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#2563EB] disabled:opacity-40"
              >
                <Video className="h-[18px] w-[18px]" />
              </button>

              {/* 话题标签选择 Popover */}
              <Popover open={tagPopoverOpen} onOpenChange={setTagPopoverOpen}>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    title="选择话题标签"
                    aria-label="选择话题标签"
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-full transition-colors",
                      selectedTagIds.length > 0
                        ? "bg-[#EFF6FF] text-[#2563EB]"
                        : "text-[#536471] hover:bg-[#F7F8FA] hover:text-[#2563EB]",
                    )}
                  >
                    <Hash className="h-[18px] w-[18px]" />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="w-64 rounded-2xl border-[#EFF1F3] p-3 shadow-lg"
                >
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#0F1419]">
                      添加话题（最多 {MAX_TAGS} 个）
                    </span>
                    <span className="text-[#8B98A5] tabular-nums">
                      {selectedTagIds.length}/{MAX_TAGS}
                    </span>
                  </div>
                  {tags.length === 0 ? (
                    <p className="py-2 text-xs text-[#8B98A5]">暂无可选话题</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {tags.map((tag) => {
                        const checked = selectedTagIds.includes(tag.id);
                        return (
                          <button
                            key={tag.id}
                            type="button"
                            onClick={() => handleToggleTag(tag.id)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                              checked
                                ? "bg-[#0F1419] text-white"
                                : "bg-[#F7F8FA] text-[#536471] hover:bg-[#EFF1F3] hover:text-[#0F1419]",
                            )}
                          >
                            {checked && <Check className="h-3 w-3" />}
                            <span>#{tag.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </PopoverContent>
              </Popover>

              {/* 匿名开关切换 */}
              <button
                type="button"
                title={anonymousEnabled ? "关闭匿名发布" : "开启匿名发布"}
                aria-label="切换匿名发布"
                aria-pressed={anonymousEnabled}
                onClick={() => setAnonymousEnabled((prev) => !prev)}
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full transition-colors",
                  anonymousEnabled
                    ? "bg-[#EFF6FF] text-[#2563EB]"
                    : "text-[#536471] hover:bg-[#F7F8FA] hover:text-[#0F1419]",
                )}
              >
                <VenetianMask className="h-[18px] w-[18px]" />
              </button>

              {/* 定时发布 / 完整长文与模板创作台入口 */}
              <button
                type="button"
                title="定时发布 / 完整长文创作"
                aria-label="前往完整创作台"
                onClick={() => {
                  if (!requireAuth("登录后即可使用定时发布与完整创作台")) {
                    return;
                  }
                  navigate("/compose");
                }}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#2563EB]"
              >
                <Clock className="h-[18px] w-[18px]" />
              </button>

              {/* 可选短标题切换按钮 */}
              <button
                type="button"
                title={showTitleInput ? "收起标题" : "添加可选短标题"}
                aria-label="添加可选短标题"
                onClick={() => setShowTitleInput((prev) => !prev)}
                className={cn(
                  "flex h-8 w-8 items-center justify-center rounded-full transition-colors",
                  showTitleInput
                    ? "bg-[#EFF6FF] text-[#2563EB]"
                    : "text-[#8B98A5] hover:bg-[#F7F8FA] hover:text-[#0F1419]",
                )}
              >
                <Type className="h-[16px] w-[16px]" />
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              {Array.from(content).length >= 700 && (
                <span
                  className={cn(
                    "text-[11.5px] tabular-nums",
                    Array.from(content).length >= CONTENT_MAX_LEN
                      ? "font-medium text-[#F43F5E]"
                      : "text-[#8B98A5]",
                  )}
                >
                  {Array.from(content).length}/{CONTENT_MAX_LEN}
                </span>
              )}
              <button
                type="button"
                disabled={isAuthenticated && !canSubmit}
                onClick={() => void handleSubmit()}
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-[#2563EB] px-5 text-[13.5px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>发布</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
