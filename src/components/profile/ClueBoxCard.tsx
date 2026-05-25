import { type FormEvent, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ImagePlus, Loader2, Send, X } from "lucide-react";
import { toast } from "sonner";
import { ApiError, getTagNames, submitClue, uploadFile } from "@/api";
import type { StringID } from "@/types";
import { queryKeys } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores";
import { Input, Progress, Switch, Textarea } from "@/components/ui";

interface ClueImageItem {
  id: string;
  url: string;
  previewUrl: string;
  uploading: boolean;
  progress: number;
}

const MAX_CLUE_IMAGES = 9;
const MAX_CLUE_DESC_LEN = 500;

export interface ClueBoxCardProps {
  /** 保留可选属性兼容外部引用 */
  highlighted?: boolean;
}

/** Screen 5 Tab 3：投稿线索表单（描述、多图 MinIO 直传、意向话题、匿名开关与选填联系方式） */
export function ClueBoxCard(_props: ClueBoxCardProps) {
  const requireAuth = useAuthStore((s) => s.requireAuth);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [description, setDescription] = useState("");
  const [images, setImages] = useState<ClueImageItem[]>([]);
  const [anonymousEnabled, setAnonymousEnabled] = useState(false);
  const [contactType, setContactType] = useState<1 | 2>(2);
  const [contactValue, setContactValue] = useState("");
  const [selectedTags, setSelectedTags] = useState<StringID[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const tagsQuery = useQuery({
    queryKey: queryKeys.tags(3),
    queryFn: async () => {
      const both = await getTagNames(3);
      return both.length > 0 ? both : getTagNames(1);
    },
    staleTime: 5 * 60 * 1000,
  });

  const handleUploadClueImages = async (fileList: FileList) => {
    if (!requireAuth("登录后即可上传投稿线索图片")) {
      return;
    }
    const files = Array.from(fileList).filter((f) =>
      f.type.startsWith("image/"),
    );
    if (files.length === 0) {
      toast.error("请选择 JPG 或 PNG 图片");
      return;
    }
    const remain = MAX_CLUE_IMAGES - images.length;
    if (remain <= 0) {
      toast.warning(`最多上传 ${MAX_CLUE_IMAGES} 张配图`);
      return;
    }

    for (const file of files.slice(0, remain)) {
      const itemId = `clue_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const previewUrl = URL.createObjectURL(file);
      setImages((prev) => [
        ...prev,
        { id: itemId, url: "", previewUrl, uploading: true, progress: 10 },
      ]);

      try {
        const res = await uploadFile(file, "community_clue", {
          onProgress: ({ percent }) => {
            setImages((prev) =>
              prev.map((img) =>
                img.id === itemId
                  ? { ...img, progress: Math.max(percent, 10) }
                  : img,
              ),
            );
          },
        });
        setImages((prev) =>
          prev.map((img) =>
            img.id === itemId
              ? { ...img, url: res.public_url, uploading: false, progress: 100 }
              : img,
          ),
        );
      } catch (err) {
        setImages((prev) => prev.filter((img) => img.id !== itemId));
        URL.revokeObjectURL(previewUrl);
        toast.error(
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : "图片上传失败",
        );
      }
    }
  };

  const handleRemoveImage = (itemId: string) => {
    setImages((prev) => {
      const target = prev.find((i) => i.id === itemId);
      if (target?.previewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((i) => i.id !== itemId);
    });
  };

  const toggleTag = (tagId: StringID) => {
    setSelectedTags((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : prev.length >= 3
          ? prev
          : [...prev, tagId],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!requireAuth("登录后即可向社区提交选题与投稿线索")) {
      return;
    }

    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      toast.error("请先填写你想推荐的选题或线索内容");
      return;
    }
    if (Array.from(trimmedDesc).length > MAX_CLUE_DESC_LEN) {
      toast.error(`线索描述不能超过 ${MAX_CLUE_DESC_LEN} 字`);
      return;
    }
    if (images.some((i) => i.uploading)) {
      toast.warning("图片正在上传中，请稍候提交");
      return;
    }

    const uploadedUrls = images.map((i) => i.url).filter(Boolean);
    const trimmedContact = contactValue.trim();

    setSubmitting(true);
    try {
      await submitClue({
        description: trimmedDesc,
        content_source: 1,
        anonymousEnabled,
        intent_tags: selectedTags.length > 0 ? selectedTags : undefined,
        contact_type: trimmedContact ? contactType : undefined,
        contact_value: trimmedContact || undefined,
        imageUrls: uploadedUrls.length > 0 ? uploadedUrls : undefined,
      });

      // 重置表单并释放本地预览 URL
      for (const img of images) {
        if (img.previewUrl.startsWith("blob:")) {
          URL.revokeObjectURL(img.previewUrl);
        }
      }
      setDescription("");
      setImages([]);
      setAnonymousEnabled(false);
      setContactValue("");
      setSelectedTags([]);
      toast.success("投稿线索已提交，感谢你的分享！");
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "提交线索失败，请稍后重试";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const descCount = Array.from(description).length;
  const availableTags = (tagsQuery.data ?? []).slice(0, 8);

  return (
    <section className="bg-white px-5 py-6 sm:px-6">
      <div className="mb-5">
        <h2 className="text-[17px] font-bold tracking-tight text-[#0F1419]">
          投递社区线索
        </h2>
        <p className="mt-1 text-[13px] text-[#536471]">
          有想看的话题、好物推荐或精选投稿线索？直接发给社区编辑。
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* 线索描述 */}
        <div className="space-y-1.5">
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={MAX_CLUE_DESC_LEN}
            rows={5}
            placeholder="写下你想推荐的话题、选题思路或线索说明..."
            disabled={submitting}
            className="resize-none rounded-[12px] border-[#E5E7EB] bg-[#F7F8FA] p-3.5 text-[14px] leading-relaxed text-[#0F1419] placeholder:text-[#8B98A5] focus-visible:border-[#2563EB] focus-visible:bg-white focus-visible:ring-[#2563EB]/15"
          />
          <div className="text-right text-[12px] text-[#8B98A5] tabular-nums">
            {descCount}/{MAX_CLUE_DESC_LEN}
          </div>
        </div>

        {/* 多图 MinIO 直传区 */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[#536471]">
              补充配图（选填，最多 {MAX_CLUE_IMAGES} 张）
            </span>
            {images.length > 0 && (
              <span className="text-[12px] text-[#8B98A5] tabular-nums">
                {images.length}/{MAX_CLUE_IMAGES}
              </span>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleUploadClueImages(e.target.files);
                e.target.value = "";
              }
            }}
          />

          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
            {images.map((img) => (
              <div
                key={img.id}
                className="group relative aspect-square overflow-hidden rounded-[12px] border border-[#EFF1F3] bg-[#F7F8FA]"
              >
                <img
                  src={img.url || img.previewUrl}
                  alt="线索配图"
                  className="h-full w-full object-cover"
                />
                {img.uploading ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-black/55 px-2 text-white">
                    <span className="text-[11px] font-medium tabular-nums">
                      {img.progress}%
                    </span>
                    <Progress value={img.progress} className="h-1 w-full" />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleRemoveImage(img.id)}
                    className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-[#F43F5E]"
                    aria-label="删除配图"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}

            {images.length < MAX_CLUE_IMAGES && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => fileInputRef.current?.click()}
                className="flex aspect-square flex-col items-center justify-center gap-1 rounded-[12px] border border-dashed border-[#D1D5DB] bg-[#F7F8FA] text-[#536471] transition-colors hover:border-[#2563EB] hover:bg-[#EFF6FF]/40 hover:text-[#2563EB] disabled:opacity-50"
              >
                <ImagePlus className="h-5 w-5" />
                <span className="text-[12px] font-medium">上传图片</span>
              </button>
            )}
          </div>
        </div>

        {/* 可选关联话题（最多 3 个） */}
        {availableTags.length > 0 && (
          <div className="space-y-2">
            <span className="text-[13px] font-medium text-[#536471]">
              关联话题（最多选 3 个）
            </span>
            <div className="flex flex-wrap gap-2">
              {availableTags.map((tag) => {
                const active = selectedTags.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.id)}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors",
                      active
                        ? "border-[#0F1419] bg-[#0F1419] text-white"
                        : "border-[#E5E7EB] bg-white text-[#536471] hover:border-[#CBD5E1] hover:text-[#0F1419]",
                    )}
                  >
                    {active && <Check className="h-3 w-3" />}#{tag.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 匿名开关与选填联系方式 */}
        <div className="space-y-4 border-t border-[#EFF1F3] pt-5">
          <div className="flex items-center justify-between">
            <div>
              <label
                htmlFor="clue-anonymous-switch"
                className="cursor-pointer text-[14px] font-medium text-[#0F1419]"
              >
                匿名投稿
              </label>
              <p className="text-[12px] text-[#8B98A5]">
                开启后隐藏你的昵称信息，仅提交线索内容
              </p>
            </div>
            <Switch
              id="clue-anonymous-switch"
              checked={anonymousEnabled}
              onCheckedChange={setAnonymousEnabled}
              disabled={submitting}
            />
          </div>

          <div className="space-y-1.5">
            <span className="text-[13px] font-medium text-[#536471]">
              联系方式（选填）
            </span>
            <div className="flex items-center gap-2">
              <div className="inline-flex h-10 shrink-0 rounded-[10px] bg-[#F7F8FA] p-1">
                <button
                  type="button"
                  onClick={() => setContactType(2)}
                  className={cn(
                    "rounded-[8px] px-3 text-[12px] font-medium transition-colors",
                    contactType === 2
                      ? "bg-white text-[#0F1419]"
                      : "text-[#536471] hover:text-[#0F1419]",
                  )}
                >
                  微信
                </button>
                <button
                  type="button"
                  onClick={() => setContactType(1)}
                  className={cn(
                    "rounded-[8px] px-3 text-[12px] font-medium transition-colors",
                    contactType === 1
                      ? "bg-white text-[#0F1419]"
                      : "text-[#536471] hover:text-[#0F1419]",
                  )}
                >
                  手机
                </button>
              </div>
              <Input
                value={contactValue}
                onChange={(e) => setContactValue(e.target.value)}
                maxLength={64}
                placeholder={
                  contactType === 2 ? "填写微信号（选填）" : "填写手机号（选填）"
                }
                disabled={submitting}
                className="h-10 rounded-[10px] border-[#E5E7EB] bg-white text-[14px] text-[#0F1419]"
              />
            </div>
          </div>
        </div>

        {/* 提交按钮 */}
        <div className="pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#0F1419] px-6 text-[14px] font-semibold text-white transition-colors hover:bg-[#272C30] disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            提交线索
          </button>
        </div>
      </form>
    </section>
  );
}
