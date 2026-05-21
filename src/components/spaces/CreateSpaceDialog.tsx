import { type FormEvent, useState } from "react";
import { Globe, Loader2, Lock, PlusCircle } from "lucide-react";
import { toast } from "sonner";
import { ApiError, createSpace } from "@/api";
import type { SpaceInfo, SpaceVisibility } from "@/types";
import { cn } from "@/lib/utils";
import { useAuthStore, useSpaceStore } from "@/stores";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
} from "@/components/ui";

/** 严格匹配 account-service OpenAPI 的空间 slug 正则 */
const SPACE_SLUG_REGEX = /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/;

export interface CreateSpaceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (space: SpaceInfo) => void;
}

/** 创建新空间 / 圈子弹窗（对接 POST /api/v1/spaces） */
export function CreateSpaceDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateSpaceDialogProps) {
  const requireAuth = useAuthStore((s) => s.requireAuth);
  const { spaces, setSpaces, markSpaceJoined, setCurrentSpaceId } =
    useSpaceStore();

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState<SpaceVisibility>("public");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resetForm = () => {
    setName("");
    setSlug("");
    setDescription("");
    setVisibility("public");
    setErrorMsg(null);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setErrorMsg(null);
    }
    onOpenChange(nextOpen);
  };

  /** 将用户输入自动标准化为合法小写 slug 候选 */
  const handleSlugChange = (raw: string) => {
    const normalized = raw
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "-")
      .replace(/-{2,}/g, "-");
    setSlug(normalized);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!requireAuth("登录后即可创建新的社区空间与圈子")) {
      onOpenChange(false);
      return;
    }

    const trimmedName = name.trim();
    const trimmedSlug = slug.trim().replace(/^-+|-+$/g, "");
    const trimmedDesc = description.trim();

    if (!trimmedName) {
      setErrorMsg("请输入空间名称");
      return;
    }
    if (trimmedName.length > 128) {
      setErrorMsg("空间名称不能超过 128 个字符");
      return;
    }
    if (!SPACE_SLUG_REGEX.test(trimmedSlug)) {
      setErrorMsg(
        "空间标识 slug 须由小写字母、数字和短横线组成（1-64 位，首尾须为字母或数字）",
      );
      return;
    }
    if (trimmedDesc.length > 512) {
      setErrorMsg("空间简介不能超过 512 个字符");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const created = await createSpace({
        name: trimmedName,
        slug: trimmedSlug,
        description: trimmedDesc || undefined,
        visibility,
      });

      // 同步写入本地空间列表并标记为已加入
      markSpaceJoined(created.space_id);
      if (!spaces.some((s) => s.space_id === created.space_id)) {
        setSpaces([created, ...spaces]);
      }
      setCurrentSpaceId(created.space_id);

      toast.success(`空间「${created.name}」创建成功，已设为当前空间`);
      resetForm();
      onOpenChange(false);
      onCreated?.(created);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "创建空间失败，请检查名称或 slug 是否已被占用";
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="rounded-[18px] border-[#EFF1F3] bg-white sm:max-w-[460px]">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#EFF6FF] text-[#2563EB]">
              <PlusCircle className="h-4 w-4" />
            </span>
            <DialogTitle className="text-[17px] font-bold text-[#0F1419]">
              创建新空间 / 圈子
            </DialogTitle>
          </div>
          <DialogDescription className="text-[13px] text-[#536471]">
            为团队或兴趣方向创建专属内容圈子，创建后你将自动成为空间管理员。
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {errorMsg && (
            <div className="rounded-[10px] bg-rose-50 px-3 py-2 text-[12px] text-rose-600">
              {errorMsg}
            </div>
          )}

          <div className="space-y-1.5">
            <Label
              htmlFor="space-create-name"
              className="text-[13px] font-medium text-[#536471]"
            >
              空间名称 *
            </Label>
            <Input
              id="space-create-name"
              placeholder="例如：周末摄影角"
              maxLength={128}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={submitting}
              className="h-10 rounded-[10px] border-[#E5E7EB] text-[14px]"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="space-create-slug"
                className="text-[13px] font-medium text-[#536471]"
              >
                空间唯一标识 (slug) *
              </Label>
              {slug && (
                <span className="font-mono text-[12px] text-[#2563EB]">
                  @{slug}
                </span>
              )}
            </div>
            <Input
              id="space-create-slug"
              placeholder="例如：weekend-photo（小写字母、数字与短横线）"
              maxLength={64}
              value={slug}
              onChange={(e) => handleSlugChange(e.target.value)}
              disabled={submitting}
              className="h-10 rounded-[10px] border-[#E5E7EB] font-mono text-[13px]"
            />
          </div>

          <div className="space-y-1.5">
            <Label
              htmlFor="space-create-desc"
              className="text-[13px] font-medium text-[#536471]"
            >
              空间简介
            </Label>
            <Textarea
              id="space-create-desc"
              rows={3}
              maxLength={512}
              placeholder="用一两句话介绍这个圈子的讨论主题与欢迎内容..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={submitting}
              className="resize-none rounded-[10px] border-[#E5E7EB] text-[14px]"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-[13px] font-medium text-[#536471]">
              空间可见性
            </Label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setVisibility("public")}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-[12px] border p-3 text-left transition-colors",
                  visibility === "public"
                    ? "border-[#2563EB] bg-[#EFF6FF]/60"
                    : "border-[#EFF1F3] bg-[#F7F8FA] hover:border-[#D1D5DB]",
                )}
              >
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0F1419]">
                  <Globe className="h-4 w-4 text-[#10B981]" />
                  公开空间
                </span>
                <span className="text-[11px] leading-relaxed text-[#536471]">
                  展示在广场，所有成员可自由浏览并加入
                </span>
              </button>

              <button
                type="button"
                onClick={() => setVisibility("private")}
                className={cn(
                  "flex flex-col items-start gap-1 rounded-[12px] border p-3 text-left transition-colors",
                  visibility === "private"
                    ? "border-[#2563EB] bg-[#EFF6FF]/60"
                    : "border-[#EFF1F3] bg-[#F7F8FA] hover:border-[#D1D5DB]",
                )}
              >
                <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0F1419]">
                  <Lock className="h-4 w-4 text-[#536471]" />
                  私密空间
                </span>
                <span className="text-[11px] leading-relaxed text-[#536471]">
                  仅受邀成员与管理员可见，不对外开放加入
                </span>
              </button>
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              disabled={submitting}
              className="inline-flex h-9 items-center justify-center rounded-full border border-[#E5E7EB] bg-white px-4 text-[13px] font-medium text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419] disabled:opacity-50"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#0F1419] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[#272C30] disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              创建空间
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
