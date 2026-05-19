import { type DragEvent, useRef, useState } from "react";
import {
  Check,
  Film,
  ImagePlus,
  Loader2,
  Palette,
  Plus,
  Star,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError, uploadFile } from "@/api";
import type { PostType } from "@/types";
import { cn, formatDuration } from "@/lib/utils";
import { useAuthStore } from "@/stores";
import { Input, Progress } from "@/components/ui";
import {
  extractVideoMetadata,
  findPresetTemplate,
  isHttpImageUrl,
  PRESET_TEMPLATE_CARDS,
} from "./templates";

/** 图文模式单张图片项 */
export interface UploadedImageItem {
  id: string;
  url: string;
  previewUrl: string;
  status: "uploading" | "done" | "error";
  progress: number;
  errorMsg?: string;
}

/** 视频模式状态结构 */
export interface UploadedVideoState {
  url: string;
  duration: number;
  coverUrl: string;
  uploadingVideo: boolean;
  videoProgress: number;
  uploadingCover: boolean;
  coverProgress: number;
  fileName?: string;
}

export interface MediaUploaderProps {
  postType: PostType;
  images: UploadedImageItem[];
  onImagesChange: (
    updater: (prev: UploadedImageItem[]) => UploadedImageItem[],
  ) => void;
  video: UploadedVideoState;
  onVideoChange: (
    updater: (prev: UploadedVideoState) => UploadedVideoState,
  ) => void;
  coverText: string;
  onCoverTextChange: (value: string) => void;
  coverTemplateId: string;
  coverBackgroundColor: string;
  templateCoverImageUrl: string;
}

const MAX_IMAGE_COUNT = 9;
const MAX_IMAGE_SIZE_MB = 20;
const MAX_VIDEO_SIZE_MB = 200;

/** Screen 3 媒体预签名直传组件（图文 9 图直传、视频直传+自动读时长与首帧、纯文字模板配置） */
export function MediaUploader({
  postType,
  images,
  onImagesChange,
  video,
  onVideoChange,
  coverText,
  onCoverTextChange,
  coverTemplateId,
  coverBackgroundColor,
  templateCoverImageUrl,
}: MediaUploaderProps) {
  const requireAuth = useAuthStore((s) => s.requireAuth);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const videoCoverInputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const activePreset =
    findPresetTemplate(coverTemplateId, coverBackgroundColor) ??
    PRESET_TEMPLATE_CARDS[0];

  /** 处理多图直传队列 */
  const handleImageFiles = async (fileList: FileList | File[]) => {
    if (!requireAuth("登录后即可上传图片")) {
      return;
    }
    const files = Array.from(fileList).filter((f) =>
      f.type.startsWith("image/"),
    );
    if (files.length === 0) {
      toast.error("请选择 JPG、PNG 或 WebP 格式的图片");
      return;
    }

    const remain = MAX_IMAGE_COUNT - images.length;
    if (remain <= 0) {
      toast.warning(`最多可上传 ${MAX_IMAGE_COUNT} 张图片`);
      return;
    }

    const accepted = files.slice(0, remain);
    if (files.length > remain) {
      toast.info(`已超出上限，本次仅添加前 ${remain} 张图片`);
    }

    for (const file of accepted) {
      if (file.size > MAX_IMAGE_SIZE_MB * 1024 * 1024) {
        toast.error(`图片「${file.name}」超过 ${MAX_IMAGE_SIZE_MB}MB 限制`);
        continue;
      }

      const itemId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const localPreview = URL.createObjectURL(file);

      onImagesChange((prev) => [
        ...prev,
        {
          id: itemId,
          url: "",
          previewUrl: localPreview,
          status: "uploading",
          progress: 5,
        },
      ]);

      try {
        const res = await uploadFile(file, "community_post", {
          onProgress: ({ percent }) => {
            onImagesChange((prev) =>
              prev.map((item) =>
                item.id === itemId
                  ? { ...item, progress: Math.max(percent, 5) }
                  : item,
              ),
            );
          },
        });
        onImagesChange((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? {
                  ...item,
                  url: res.public_url,
                  status: "done",
                  progress: 100,
                }
              : item,
          ),
        );
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : "图片上传失败";
        onImagesChange((prev) =>
          prev.map((item) =>
            item.id === itemId
              ? { ...item, status: "error", errorMsg: msg }
              : item,
          ),
        );
        toast.error(`上传「${file.name}」失败：${msg}`);
      }
    }
  };

  /** 将指定图片设为第一张（封面） */
  const handleSetAsCover = (itemId: string) => {
    onImagesChange((prev) => {
      const target = prev.find((i) => i.id === itemId);
      if (!target) {
        return prev;
      }
      return [target, ...prev.filter((i) => i.id !== itemId)];
    });
    toast.success("已将该图片设为封面");
  };

  /** 移除图片项 */
  const handleRemoveImage = (itemId: string) => {
    onImagesChange((prev) => {
      const target = prev.find((i) => i.id === itemId);
      if (target?.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((i) => i.id !== itemId);
    });
  };

  /** 处理视频文件直传（自动读取时长并尝试截取首帧上传封面） */
  const handleVideoFile = async (file: File) => {
    if (!requireAuth("登录后即可上传视频")) {
      return;
    }
    if (!file.type.startsWith("video/")) {
      toast.error("请选择 MP4 或 WebM 格式的视频文件");
      return;
    }
    if (file.size > MAX_VIDEO_SIZE_MB * 1024 * 1024) {
      toast.error(`视频文件不能超过 ${MAX_VIDEO_SIZE_MB}MB`);
      return;
    }

    onVideoChange((prev) => ({
      ...prev,
      uploadingVideo: true,
      videoProgress: 4,
      fileName: file.name,
    }));

    // 并行解析视频时长与首帧画面
    const metaPromise = extractVideoMetadata(file);

    try {
      const uploadRes = await uploadFile(file, "community_post", {
        onProgress: ({ percent }) => {
          onVideoChange((prev) => ({
            ...prev,
            videoProgress: Math.max(percent, 5),
          }));
        },
      });
      const meta = await metaPromise;
      onVideoChange((prev) => ({
        ...prev,
        url: uploadRes.public_url,
        duration: meta.duration > 0 ? meta.duration : prev.duration,
        uploadingVideo: false,
        videoProgress: 100,
      }));
      toast.success(
        meta.duration > 0
          ? `视频上传完成（时长 ${formatDuration(meta.duration)}）`
          : "视频上传完成",
      );

      // 若尚未设置封面图且成功截取了首帧，自动直传作为默认视频封面
      if (!video.coverUrl && meta.posterFile) {
        onVideoChange((prev) => ({
          ...prev,
          uploadingCover: true,
          coverProgress: 10,
        }));
        try {
          const coverRes = await uploadFile(meta.posterFile, "community_post", {
            onProgress: ({ percent }) => {
              onVideoChange((prev) => ({ ...prev, coverProgress: percent }));
            },
          });
          onVideoChange((prev) => ({
            ...prev,
            coverUrl: coverRes.public_url,
            uploadingCover: false,
            coverProgress: 100,
          }));
        } catch {
          onVideoChange((prev) => ({ ...prev, uploadingCover: false }));
        }
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "视频上传失败";
      onVideoChange((prev) => ({
        ...prev,
        uploadingVideo: false,
        videoProgress: 0,
      }));
      toast.error(`视频上传失败：${msg}`);
    }
  };

  /** 手动上传或替换视频封面图 */
  const handleVideoCoverFile = async (file: File) => {
    if (!requireAuth("登录后即可上传视频封面图")) {
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("封面图须为 JPG、PNG 或 WebP 图片");
      return;
    }
    onVideoChange((prev) => ({
      ...prev,
      uploadingCover: true,
      coverProgress: 10,
    }));
    try {
      const res = await uploadFile(file, "community_post", {
        onProgress: ({ percent }) => {
          onVideoChange((prev) => ({ ...prev, coverProgress: percent }));
        },
      });
      onVideoChange((prev) => ({
        ...prev,
        coverUrl: res.public_url,
        uploadingCover: false,
        coverProgress: 100,
      }));
      toast.success("视频封面上传成功");
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "封面上传失败";
      onVideoChange((prev) => ({ ...prev, uploadingCover: false }));
      toast.error(msg);
    }
  };

  const handleDropImages = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files?.length) {
      void handleImageFiles(e.dataTransfer.files);
    }
  };

  const handleDropVideo = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleVideoFile(file);
    }
  };

  // ==================== 模式 1：图文帖（最多 9 图直传网格） ====================
  if (postType === 1) {
    const canAddMore = images.length < MAX_IMAGE_COUNT;

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-[#0F1419]">
              添加图片
            </span>
            <span className="hidden text-[12px] text-[#8B98A5] sm:inline">
              首张作为默认封面，支持拖拽上传，最多 {MAX_IMAGE_COUNT} 张
            </span>
          </div>
          <span className="text-[12px] font-medium text-[#8B98A5] tabular-nums">
            {images.length}/{MAX_IMAGE_COUNT}
          </span>
        </div>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleImageFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
          {images.map((item, idx) => {
            const isCover = idx === 0;
            const imgSrc = item.url || item.previewUrl;
            return (
              <div
                key={item.id}
                className={cn(
                  "group relative aspect-square overflow-hidden rounded-[12px] border bg-[#F7F8FA]",
                  item.status === "error"
                    ? "border-rose-200 bg-rose-50/40"
                    : "border-[#EFF1F3]",
                )}
              >
                {item.status === "uploading" ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 px-3 text-center">
                    <span className="text-[12px] font-semibold text-[#0F1419] tabular-nums">
                      上传中 {item.progress}%
                    </span>
                    <Progress value={item.progress} className="h-1.5 w-full" />
                  </div>
                ) : item.status === "error" ? (
                  <div className="flex h-full flex-col items-center justify-center gap-1.5 px-2 text-center">
                    <span className="text-[12px] font-medium text-rose-600">
                      上传失败
                    </span>
                    <span className="line-clamp-2 text-[11px] text-rose-500">
                      {item.errorMsg || "请移除后重试"}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(item.id)}
                      className="mt-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-rose-600 hover:bg-rose-50"
                    >
                      移除
                    </button>
                  </div>
                ) : (
                  <>
                    <img
                      src={imgSrc}
                      alt={`媒体图片 ${idx + 1}`}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    {isCover && (
                      <span className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white">
                        封面
                      </span>
                    )}
                    <span
                      className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-[#10B981] text-white transition-opacity group-hover:opacity-0"
                      title="已上传完成"
                    >
                      <Check className="h-3 w-3 stroke-[3]" />
                    </span>
                    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-black/50 p-2 opacity-0 transition-opacity group-hover:opacity-100">
                      {!isCover ? (
                        <button
                          type="button"
                          onClick={() => handleSetAsCover(item.id)}
                          className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#0F1419]"
                        >
                          <Star className="h-3 w-3 text-[#F59E0B]" />
                          设封面
                        </button>
                      ) : (
                        <span className="text-[11px] font-medium text-white">
                          当前封面
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(item.id)}
                        className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-[#F43F5E]"
                        aria-label="删除图片"
                        title="删除图片"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {canAddMore && (
            <div
              role="button"
              tabIndex={0}
              onClick={() => imageInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  imageInputRef.current?.click();
                }
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDropImages}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[12px] border border-dashed px-3 py-5 text-center transition-colors",
                images.length === 0
                  ? "col-span-2 aspect-auto min-h-[132px] sm:col-span-3 md:col-span-4"
                  : images.length <= 2
                    ? "col-span-2 aspect-auto min-h-[124px]"
                    : "aspect-square",
                dragging
                  ? "border-[#2563EB] bg-[#EFF6FF]/60 text-[#2563EB]"
                  : "border-[#D1D5DB] bg-[#F7F8FA] text-[#536471] hover:border-[#2563EB]/60 hover:bg-[#EFF6FF]/30",
              )}
            >
              <span className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#0F1419]">
                <Plus className="h-4 w-4 text-[#2563EB]" />
                添加图片
              </span>
              <span className="text-[11px] text-[#8B98A5]">
                支持 JPG / PNG / WebP，单张 ≤ {MAX_IMAGE_SIZE_MB}MB
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ==================== 模式 2：纯文字模板卡 ====================
  if (postType === 2) {
    const hasValidTemplateCover = isHttpImageUrl(templateCoverImageUrl);
    return (
      <div className="space-y-3 rounded-[14px] bg-[#F7F8FA] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#2563EB]">
              <Palette className="h-4 w-4" />
            </span>
            <div>
              <p className="text-[13px] font-semibold text-[#0F1419]">
                文字卡封面配置
              </p>
              <p className="text-[12px] text-[#536471]">
                可在右侧「文字卡模板」切换纸感色卡或官方背景
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[12px] font-medium text-[#0F1419]">
            <span
              className="h-3 w-3 rounded-full border border-black/10"
              style={{
                background: hasValidTemplateCover
                  ? `url(${templateCoverImageUrl}) center/cover`
                  : activePreset.hexColor,
              }}
            />
            {hasValidTemplateCover ? "官方图模板" : activePreset.name}
          </span>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="composer-cover-text"
            className="text-[12px] font-medium text-[#536471]"
          >
            封面金句（选填，留空默认使用动态标题）
          </label>
          <Input
            id="composer-cover-text"
            value={coverText}
            onChange={(e) => onCoverTextChange(e.target.value)}
            maxLength={60}
            placeholder="输入一句提炼文案，实时同步至右侧预览..."
            className="h-9 rounded-[10px] border-[#E5E7EB] bg-white text-[13px]"
          />
        </div>
      </div>
    );
  }

  // ==================== 模式 3：视频帖（视频直传 + 可选封面直传） ====================
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-semibold text-[#0F1419]">
            上传视频与封面
          </span>
          <span className="hidden text-[12px] text-[#8B98A5] sm:inline">
            自动读取时长并尝试截取首帧作为封面
          </span>
        </div>
        {video.duration > 0 && (
          <span className="rounded-full bg-[#EFF6FF] px-2.5 py-0.5 text-[12px] font-medium text-[#2563EB] tabular-nums">
            时长 {formatDuration(video.duration)}
          </span>
        )}
      </div>

      <input
        ref={videoInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void handleVideoFile(f);
            e.target.value = "";
          }
        }}
      />

      <input
        ref={videoCoverInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void handleVideoCoverFile(f);
            e.target.value = "";
          }
        }}
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.5fr_1fr]">
        {/* 左侧：视频直传与预览 */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDropVideo}
          className={cn(
            "relative flex min-h-[164px] flex-col items-center justify-center overflow-hidden rounded-[12px] border transition-colors",
            video.url
              ? "border-[#EFF1F3] bg-black"
              : dragging
                ? "border-dashed border-[#2563EB] bg-[#EFF6FF]/60"
                : "border-dashed border-[#D1D5DB] bg-[#F7F8FA] hover:border-[#2563EB]/60",
          )}
        >
          {video.uploadingVideo ? (
            <div className="flex w-full max-w-[240px] flex-col items-center gap-2 px-4 text-center">
              <Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" />
              <p className="text-[12px] font-semibold text-[#0F1419] tabular-nums">
                视频上传中 {video.videoProgress}%
              </p>
              <Progress value={video.videoProgress} className="h-1.5 w-full" />
              <p className="truncate text-[11px] text-[#8B98A5]">
                {video.fileName || "上传中..."}
              </p>
            </div>
          ) : video.url ? (
            <div className="relative h-full w-full">
              <video
                src={video.url}
                poster={video.coverUrl || undefined}
                controls
                className="max-h-[200px] w-full bg-black object-contain"
              />
              <div className="absolute right-2 top-2 flex items-center gap-1.5">
                <button
                  type="button"
                  className="h-7 rounded-full bg-white/95 px-2.5 text-[11px] font-medium text-[#0F1419] hover:bg-white"
                  onClick={() => videoInputRef.current?.click()}
                >
                  替换视频
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onVideoChange((prev) => ({
                      ...prev,
                      url: "",
                      duration: 0,
                      fileName: undefined,
                    }))
                  }
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white hover:bg-[#F43F5E]"
                  aria-label="移除视频"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              className="flex h-full w-full flex-col items-center justify-center gap-2 p-5 text-center"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#2563EB]">
                <Film className="h-5 w-5" />
              </span>
              <span className="text-[13px] font-semibold text-[#0F1419]">
                点击或拖拽上传视频
              </span>
              <span className="text-[11px] text-[#8B98A5]">
                支持 MP4 / WebM，单文件 ≤ {MAX_VIDEO_SIZE_MB}MB
              </span>
            </button>
          )}
        </div>

        {/* 右侧：视频封面图直传 */}
        <div className="relative flex min-h-[164px] flex-col items-center justify-center overflow-hidden rounded-[12px] border border-dashed border-[#D1D5DB] bg-[#F7F8FA]">
          {video.uploadingCover ? (
            <div className="flex w-full max-w-[180px] flex-col items-center gap-2 px-3 text-center">
              <UploadCloud className="h-5 w-5 text-[#2563EB]" />
              <p className="text-[12px] font-medium text-[#0F1419] tabular-nums">
                封面上传中 {video.coverProgress}%
              </p>
              <Progress value={video.coverProgress} className="h-1.5 w-full" />
            </div>
          ) : video.coverUrl ? (
            <div className="group relative h-full w-full">
              <img
                src={video.coverUrl}
                alt="视频封面"
                className="h-full max-h-[200px] w-full object-cover"
              />
              <span className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white">
                视频封面
              </span>
              <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-black/50 p-2 opacity-0 transition-opacity group-hover:opacity-100">
                <button
                  type="button"
                  onClick={() => videoCoverInputRef.current?.click()}
                  className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#0F1419]"
                >
                  更换封面
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onVideoChange((prev) => ({ ...prev, coverUrl: "" }))
                  }
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white hover:bg-[#F43F5E]"
                  aria-label="删除视频封面"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => videoCoverInputRef.current?.click()}
              className="flex h-full w-full flex-col items-center justify-center gap-1.5 p-4 text-center transition-colors hover:bg-[#EFF6FF]/30"
            >
              <ImagePlus className="h-5 w-5 text-[#536471]" />
              <span className="text-[12px] font-semibold text-[#0F1419]">
                上传自定义封面
              </span>
              <span className="text-[11px] leading-relaxed text-[#8B98A5]">
                上传视频时也会自动截取首帧
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
