import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { ChevronLeft, ChevronRight, Play, X } from "lucide-react";
import type { StringID } from "@/types";
import { cn, formatDuration } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui";
import {
  hasExplicitBackgroundColor,
  resolveTextCoverStyle,
} from "./coverStyles";

export interface PostMediaGridProps {
  /** 帖子主键 ID（用于稳定样式与重置状态） */
  postId: StringID;
  /** 帖子标题（用于图片 alt 与轻便签文本） */
  title: string;
  /** 真实图片列表（纯文字帖应为空数组） */
  images?: string[];
  /** 视频播放地址 */
  videoUrl?: string | null;
  /** 视频海报封面 */
  videoPoster?: string | null;
  /** 视频时长（秒） */
  videoDuration?: number;
  /** 用户显式设置的纯文字便签背景色（为空时纯文字帖不渲染任何媒体块） */
  coverBackgroundColor?: string | null;
  /** 纯文字便签引用文案 */
  coverText?: string | null;
  /** 视频播放达 80% 或播放结束时回调（用于触发完读埋点） */
  onVideoFinishRead?: () => void;
  /** 容器附加样式 */
  className?: string;
}

/**
 * EchoFeed V2 自适应真实媒体排版组件（首页时间流与详情页共用）：
 * - 纯文字（0 图无视频）：清爽纯文本，绝不强行贴假封面图；仅在显式选了背景色时展示轻便签引用条
 * - 1 张图：自然比例展示（不硬裁头），点击全屏灯箱预览
 * - 2 张 / 4 张图：紧凑双列圆角拼图
 * - 3 张 / 5~9 张图：经典微博三列九宫格（超 9 张显示 +N 遮罩），点击任意图打开灯箱左右翻页
 * - 视频帖：内嵌圆角 16:9 原生播放器（点击播放区阻止冒泡，自带时长角标）
 */
export function PostMediaGrid({
  postId,
  title,
  images = [],
  videoUrl,
  videoPoster,
  videoDuration,
  coverBackgroundColor,
  coverText,
  onVideoFinishRead,
  className,
}: PostMediaGridProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);
  const [failedImages, setFailedImages] = useState<Set<string>>(
    () => new Set(),
  );
  const videoFinishedRef = useRef(false);

  // 切换帖子时重置灯箱与视频完播态
  useEffect(() => {
    setLightboxOpen(false);
    setActiveIndex(0);
    setIsPlayingVideo(false);
    setFailedImages(new Set());
    videoFinishedRef.current = false;
  }, [postId]);

  const validImages = images.filter((url) => url && !failedImages.has(url));

  const handleVideoFinish = useCallback(() => {
    if (videoFinishedRef.current) {
      return;
    }
    videoFinishedRef.current = true;
    onVideoFinishRead?.();
  }, [onVideoFinishRead]);

  const goPrev = useCallback(() => {
    setActiveIndex((prev) =>
      prev <= 0 ? validImages.length - 1 : prev - 1,
    );
  }, [validImages.length]);

  const goNext = useCallback(() => {
    setActiveIndex((prev) =>
      prev >= validImages.length - 1 ? 0 : prev + 1,
    );
  }, [validImages.length]);

  // 灯箱开启时支持键盘左右方向键切图
  useEffect(() => {
    if (!lightboxOpen || validImages.length <= 1) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft") {
        goPrev();
      } else if (event.key === "ArrowRight") {
        goNext();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [goNext, goPrev, lightboxOpen, validImages.length]);

  const openLightbox = (event: MouseEvent, idx: number) => {
    event.stopPropagation();
    setActiveIndex(idx);
    setLightboxOpen(true);
  };

  // 1. 视频帖：内嵌圆角 16:9 原生播放器
  if (videoUrl) {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "relative mt-3 overflow-hidden rounded-xl border border-[#EFF1F3] bg-[#0F1419]",
          className,
        )}
      >
        <div className="relative aspect-video w-full bg-[#0F1419]">
          <video
            key={videoUrl}
            src={videoUrl}
            poster={videoPoster ?? undefined}
            controls
            playsInline
            preload="metadata"
            onPlay={() => setIsPlayingVideo(true)}
            onPause={() => setIsPlayingVideo(false)}
            onEnded={() => {
              setIsPlayingVideo(false);
              handleVideoFinish();
            }}
            onTimeUpdate={(event) => {
              const el = event.currentTarget;
              if (el.duration > 0 && el.currentTime / el.duration >= 0.8) {
                handleVideoFinish();
              }
            }}
            className="h-full w-full bg-[#0F1419] object-contain"
          >
            当前浏览器暂不支持原生视频播放。
          </video>

          {/* 未播放时展示右下角轻时长角标 */}
          {!isPlayingVideo &&
            typeof videoDuration === "number" &&
            videoDuration > 0 && (
              <span className="pointer-events-none absolute bottom-3 right-3 rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white tabular-nums backdrop-blur-sm">
                {formatDuration(videoDuration)}
              </span>
            )}
        </div>
      </div>
    );
  }

  // 视频帖仅有封面无视频直链时（降级占位，点击可进入详情）
  if (!videoUrl && videoPoster && validImages.length === 0) {
    return (
      <div
        className={cn(
          "relative mt-3 aspect-video w-full overflow-hidden rounded-xl border border-[#EFF1F3] bg-[#0F1419]",
          className,
        )}
      >
        <img
          src={videoPoster}
          alt={title}
          loading="lazy"
          className="h-full w-full object-cover"
        />
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/15">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm">
            <Play className="ml-0.5 h-5 w-5 fill-white" />
          </span>
        </div>
        {typeof videoDuration === "number" && videoDuration > 0 && (
          <span className="pointer-events-none absolute bottom-2.5 right-2.5 rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-medium text-white tabular-nums">
            {formatDuration(videoDuration)}
          </span>
        )}
      </div>
    );
  }

  // 2. 纯文字帖（0 图且无视频）：绝不强行贴假封面图；仅在显式配置背景色时渲染轻便签引用条
  if (validImages.length === 0) {
    if (!hasExplicitBackgroundColor(coverBackgroundColor)) {
      return null;
    }
    const noteStyle = resolveTextCoverStyle(coverBackgroundColor, postId);
    const quoteText = (coverText || title || "").trim();
    if (!quoteText) {
      return null;
    }
    return (
      <div
        style={noteStyle.style}
        className={cn(
          "mt-3 rounded-xl border border-[#EFF1F3] px-4 py-3.5",
          className,
        )}
      >
        <p
          style={{ color: noteStyle.textColor }}
          className="line-clamp-3 text-[14.5px] font-medium leading-relaxed"
        >
          {quoteText}
        </p>
      </div>
    );
  }

  // 3. 图片网格渲染（1 图 / 2·4 图双列 / 3·5~9 图三列九宫格）
  const count = validImages.length;
  const visibleImages = validImages.slice(0, 9);
  const extraCount = count > 9 ? count - 9 : 0;
  const safeIndex = Math.min(activeIndex, count - 1);
  const currentLightboxUrl = validImages[safeIndex];

  const handleImageError = (url: string) => {
    setFailedImages((prev) => {
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  };

  return (
    <div className={cn("mt-3", className)}>
      {count === 1 ? (
        /* 单图：保持自然比例，不硬裁头 */
        <button
          type="button"
          onClick={(e) => openLightbox(e, 0)}
          aria-label="点击查看大图"
          className="block max-w-full overflow-hidden rounded-xl border border-[#EFF1F3]/90 bg-[#F7F8FA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30"
        >
          <img
            src={visibleImages[0]}
            alt={title}
            loading="lazy"
            onError={() => handleImageError(visibleImages[0])}
            className="max-h-[420px] max-w-full rounded-xl object-cover transition-opacity duration-200 hover:opacity-95"
          />
        </button>
      ) : count === 2 || count === 4 ? (
        /* 2 图 / 4 图：紧凑双列圆角拼图 */
        <div className="grid grid-cols-2 gap-1.5">
          {visibleImages.map((url, idx) => (
            <button
              key={`${url}-${idx}`}
              type="button"
              onClick={(e) => openLightbox(e, idx)}
              aria-label={`查看第 ${idx + 1} 张图片`}
              className={cn(
                "group relative overflow-hidden rounded-xl border border-[#EFF1F3]/80 bg-[#F7F8FA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30",
                count === 2 ? "aspect-[4/3]" : "aspect-[16/10]",
              )}
            >
              <img
                src={url}
                alt={`${title} - 图 ${idx + 1}`}
                loading="lazy"
                onError={() => handleImageError(url)}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            </button>
          ))}
        </div>
      ) : (
        /* 3 图 / 5~9 图：经典微博三列九宫格 */
        <div className="grid grid-cols-3 gap-1.5">
          {visibleImages.map((url, idx) => {
            const isLastWithMore = idx === 8 && extraCount > 0;
            return (
              <button
                key={`${url}-${idx}`}
                type="button"
                onClick={(e) => openLightbox(e, idx)}
                aria-label={`查看第 ${idx + 1} 张图片`}
                className="group relative aspect-square overflow-hidden rounded-xl border border-[#EFF1F3]/80 bg-[#F7F8FA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/30"
              >
                <img
                  src={url}
                  alt={`${title} - 图 ${idx + 1}`}
                  loading="lazy"
                  onError={() => handleImageError(url)}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                {isLastWithMore && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-lg font-bold text-white tabular-nums backdrop-blur-[1px]">
                    +{extraCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* 全屏大图灯箱（支持左右翻页与键盘快捷键） */}
      <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
        <DialogContent
          hideCloseButton
          onClick={(e) => e.stopPropagation()}
          className="max-w-4xl border-0 bg-[#0F1419]/95 p-3 text-white shadow-2xl sm:p-4"
        >
          <DialogTitle className="sr-only">查看大图</DialogTitle>
          <DialogDescription className="sr-only">
            {title}（第 {safeIndex + 1} / {count} 张）
          </DialogDescription>

          <div className="relative flex min-h-[280px] items-center justify-center">
            {currentLightboxUrl && (
              <img
                src={currentLightboxUrl}
                alt={`${title} - 大图 ${safeIndex + 1}`}
                className="max-h-[82vh] max-w-full rounded-lg object-contain"
              />
            )}

            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="关闭预览"
              className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
            >
              <X className="h-5 w-5" />
            </button>

            {count > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="上一张"
                  className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="下一张"
                  className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}
          </div>

          {count > 1 && (
            <div className="flex items-center justify-center pt-1 text-xs text-white/75 tabular-nums">
              <span>
                {safeIndex + 1} / {count}
              </span>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
