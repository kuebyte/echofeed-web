import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  Compass,
  Loader2,
  Lock,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError, joinSpace, leaveSpace, listSpaces } from "@/api";
import type { SpaceInfo, StringID } from "@/types";
import { queryClient, queryKeys } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { useAuthStore, useSpaceStore } from "@/stores";
import { Skeleton } from "@/components/ui";
import { CreateSpaceDialog } from "./CreateSpaceDialog";

/** 空间头像柔和低饱和色板 */
const SPACE_TINT_PALETTE = [
  "bg-[#EFF6FF] text-[#2563EB]",
  "bg-[#FEF3C7] text-[#D97706]",
  "bg-[#F3F4F6] text-[#4B5563]",
  "bg-[#ECFDF5] text-[#059669]",
  "bg-[#F5F3FF] text-[#7C3AED]",
  "bg-[#FFF1F2] text-[#E11D48]",
] as const;

function pickSpaceTint(spaceId: StringID): string {
  let hash = 0;
  for (let i = 0; i < spaceId.length; i += 1) {
    hash = (hash * 31 + spaceId.charCodeAt(i)) % SPACE_TINT_PALETTE.length;
  }
  return SPACE_TINT_PALETTE[Math.abs(hash) % SPACE_TINT_PALETTE.length];
}

export interface SpacesDirectorySectionProps {
  highlighted?: boolean;
}

/** Screen 4 下半区：发现更多空间 / 圈子（关键词防抖搜索 + 创建空间 + 加入/退出与切换当前空间） */
export function SpacesDirectorySection({
  highlighted = false,
}: SpacesDirectorySectionProps) {
  const { user, requireAuth } = useAuthStore();
  const {
    currentSpaceId,
    joinedSpaceIds,
    setCurrentSpaceId,
    setSpaces,
    markSpaceJoined,
    markSpaceLeft,
  } = useSpaceStore();

  const [keywordInput, setKeywordInput] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [busySpaceId, setBusySpaceId] = useState<StringID | null>(null);

  // 300ms 防抖关键词查询
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedKeyword(keywordInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [keywordInput]);

  const queryParams = {
    page: 1,
    page_size: 30,
    keyword: debouncedKeyword || undefined,
  };

  const spacesQuery = useQuery({
    queryKey: queryKeys.spaces(queryParams),
    queryFn: () => listSpaces(queryParams),
    staleTime: 60 * 1000,
  });

  // 无搜索词时同步空间列表至全局 spaceStore
  useEffect(() => {
    if (!debouncedKeyword && spacesQuery.data?.items?.length) {
      setSpaces(spacesQuery.data.items);
    }
  }, [debouncedKeyword, setSpaces, spacesQuery.data?.items]);

  const items = spacesQuery.data?.items ?? [];

  const isSpaceJoined = (space: SpaceInfo): boolean => {
    return (
      joinedSpaceIds.includes(space.space_id) ||
      (Boolean(user?.primary_space_id) &&
        user?.primary_space_id === space.space_id)
    );
  };

  const handleJoin = async (space: SpaceInfo) => {
    if (!requireAuth(`登录后即可加入「${space.name}」空间`)) {
      return;
    }
    setBusySpaceId(space.space_id);
    try {
      const res = await joinSpace(space.space_id);
      markSpaceJoined(space.space_id);
      toast.success(
        res.already_joined
          ? `你已是「${space.name}」成员`
          : `已成功加入「${space.name}」`,
      );
      void queryClient.invalidateQueries({ queryKey: ["spaces"] });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "加入空间失败，请稍后重试";
      toast.error(msg);
    } finally {
      setBusySpaceId(null);
    }
  };

  const handleLeave = async (space: SpaceInfo) => {
    if (!requireAuth("请先登录后再管理空间成员关系")) {
      return;
    }
    if (user?.primary_space_id === space.space_id) {
      toast.info("主空间暂不支持直接退出");
      return;
    }
    setBusySpaceId(space.space_id);
    try {
      await leaveSpace(space.space_id);
      markSpaceLeft(space.space_id);
      toast.success(`已退出「${space.name}」`);
      void queryClient.invalidateQueries({ queryKey: ["spaces"] });
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "退出空间失败，请稍后重试";
      toast.error(msg);
    } finally {
      setBusySpaceId(null);
    }
  };

  const handleSetActiveSpace = (space: SpaceInfo) => {
    setCurrentSpaceId(space.space_id);
    void queryClient.invalidateQueries({ queryKey: ["community", "feed"] });
    void queryClient.invalidateQueries({
      queryKey: ["community", "contribution-rank"],
    });
    toast.success(`已切换当前空间为「${space.name}」`);
  };

  const handleOpenCreate = () => {
    if (!requireAuth("登录后即可创建新的社区空间与圈子")) {
      return;
    }
    setCreateOpen(true);
  };

  return (
    <section
      id="section-spaces"
      className={cn("px-5 py-6 sm:px-6", highlighted && "scroll-mt-4")}
    >
      {/* 顶栏：标题 + 搜索框 + 创建新空间按钮 */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[18px] font-bold tracking-tight text-[#0F1419]">
            发现更多圈子
          </h2>
          {spacesQuery.data?.total !== undefined && (
            <span className="rounded-full bg-[#F7F8FA] px-2.5 py-0.5 text-[12px] font-medium text-[#536471] tabular-nums">
              {spacesQuery.data.total} 个空间
            </span>
          )}
        </div>

        <div className="flex flex-1 flex-wrap items-center justify-end gap-2.5 sm:flex-initial">
          <div className="relative w-full sm:w-[230px]">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8B98A5]" />
            <input
              type="text"
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              placeholder="搜索空间名称或标识..."
              className="h-9 w-full rounded-full border border-transparent bg-[#F7F8FA] pl-9 pr-8 text-[13px] text-[#0F1419] placeholder:text-[#8B98A5] transition-colors focus:border-[#2563EB] focus:bg-white focus:outline-none"
            />
            {keywordInput && (
              <button
                type="button"
                onClick={() => setKeywordInput("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8B98A5] hover:text-[#0F1419]"
                aria-label="清空搜索"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#0F1419] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#272C30]"
          >
            <Plus className="h-4 w-4" />
            创建空间
          </button>
        </div>
      </div>

      {/* 空间卡片网格 */}
      {spacesQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-[176px] rounded-[14px]" />
          ))}
        </div>
      ) : spacesQuery.isError ? (
        <div className="rounded-[16px] bg-[#F7F8FA] p-8 text-center">
          <p className="text-[14px] font-semibold text-[#0F1419]">
            加载空间列表失败
          </p>
          <p className="mt-1 text-[12px] text-[#536471]">
            {spacesQuery.error instanceof ApiError
              ? spacesQuery.error.message
              : "请稍后重试"}
          </p>
          <button
            type="button"
            className="mt-4 inline-flex h-8 items-center justify-center rounded-full border border-[#E5E7EB] bg-white px-4 text-[12px] font-medium text-[#0F1419] hover:bg-[#F7F8FA]"
            onClick={() => void spacesQuery.refetch()}
          >
            重试
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[16px] bg-[#F7F8FA] px-6 py-14 text-center">
          <Users className="h-8 w-8 text-[#CBD5E1]" />
          <p className="mt-3 text-[14px] font-semibold text-[#0F1419]">
            {debouncedKeyword
              ? `未找到与「${debouncedKeyword}」匹配的空间`
              : "暂无公开空间"}
          </p>
          <p className="mt-1 text-[12px] text-[#536471]">
            换个关键词试试，或点击右上角创建一个新圈子。
          </p>
          {debouncedKeyword && (
            <button
              type="button"
              className="mt-4 inline-flex h-8 items-center justify-center rounded-full border border-[#E5E7EB] bg-white px-4 text-[12px] font-medium text-[#0F1419] hover:bg-[#F7F8FA]"
              onClick={() => setKeywordInput("")}
            >
              清空筛选
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
          {items.map((space) => {
            const joined = isSpaceJoined(space);
            const isCurrent = currentSpaceId === space.space_id;
            const isPrivate = space.visibility === "private";
            const isBusy = busySpaceId === space.space_id;
            const isPrimary = user?.primary_space_id === space.space_id;
            const tint = pickSpaceTint(space.space_id);

            return (
              <div
                key={space.space_id}
                className={cn(
                  "flex flex-col justify-between rounded-[14px] border p-4 transition-colors",
                  isCurrent
                    ? "border-[#2563EB]/60 bg-[#2563EB]/[0.02]"
                    : "border-[#EFF1F3] bg-white hover:border-[#D1D5DB]",
                )}
              >
                <div>
                  {/* 顶部：图标 + 名称/@slug + 公开/私密轻徽标 */}
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      {space.avatar_url ? (
                        <img
                          src={space.avatar_url}
                          alt={space.name}
                          className="h-10 w-10 shrink-0 rounded-[10px] border border-[#EFF1F3] object-cover"
                        />
                      ) : (
                        <div
                          className={cn(
                            "flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] text-[15px] font-bold",
                            tint,
                          )}
                        >
                          {Array.from(space.name.trim())[0] || "空"}
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h3 className="truncate text-[15px] font-bold text-[#0F1419]">
                            {space.name}
                          </h3>
                          {isCurrent && (
                            <span className="shrink-0 rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-semibold text-[#2563EB]">
                              当前
                            </span>
                          )}
                        </div>
                        <p className="truncate font-mono text-[12px] text-[#8B98A5]">
                          @{space.slug}
                        </p>
                      </div>
                    </div>

                    {isPrivate ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F7F8FA] px-2 py-0.5 text-[11px] font-medium text-[#536471]">
                        <Lock className="h-3 w-3" />
                        私密
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-medium text-[#059669]">
                        公开
                      </span>
                    )}
                  </div>

                  {/* 中部：简介 */}
                  <p className="mt-3 line-clamp-2 min-h-[38px] text-[13px] leading-relaxed text-[#536471]">
                    {space.description?.trim() ||
                      "欢迎加入该圈子交流观点、分享日常与好内容。"}
                  </p>
                </div>

                {/* 底部操作区 */}
                <div className="mt-4 flex items-center gap-2">
                  {isPrivate && !joined ? (
                    <button
                      type="button"
                      disabled
                      className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-full bg-[#F7F8FA] text-[12px] font-medium text-[#8B98A5]"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      私密空间（仅限受邀）
                    </button>
                  ) : joined ? (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleLeave(space)}
                        className="inline-flex h-8 flex-1 items-center justify-center rounded-full border border-[#E5E7EB] bg-white px-3 text-[12px] font-medium text-[#536471] transition-colors hover:border-rose-200 hover:bg-rose-50/70 hover:text-[#F43F5E] disabled:opacity-50"
                        title={
                          isPrimary ? "主空间不支持退出" : "点击退出当前空间"
                        }
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : isPrimary ? (
                          "主空间 · 已加入"
                        ) : (
                          "已加入 · 退出"
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isCurrent}
                        onClick={() => handleSetActiveSpace(space)}
                        className={cn(
                          "inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-[12px] font-medium transition-colors",
                          isCurrent
                            ? "bg-[#EFF6FF] text-[#2563EB]"
                            : "border border-[#E5E7EB] bg-white text-[#2563EB] hover:bg-[#EFF6FF]",
                        )}
                      >
                        {isCurrent ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            当前
                          </>
                        ) : (
                          <>
                            <Compass className="h-3.5 w-3.5" />
                            切换
                          </>
                        )}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleJoin(space)}
                        className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-full bg-[#0F1419] px-3 text-[12px] font-semibold text-white transition-colors hover:bg-[#272C30] disabled:opacity-50"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Plus className="h-3.5 w-3.5" />
                        )}
                        加入空间
                      </button>
                      <button
                        type="button"
                        disabled={isCurrent}
                        onClick={() => handleSetActiveSpace(space)}
                        className="inline-flex h-8 shrink-0 items-center justify-center rounded-full border border-[#E5E7EB] bg-white px-3 text-[12px] font-medium text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419] disabled:opacity-50"
                        title="设为当前浏览空间（透传 X-Space-Id）"
                      >
                        {isCurrent ? "当前" : "浏览"}
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 创建新空间弹窗 */}
      <CreateSpaceDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={() => {
          void queryClient.invalidateQueries({ queryKey: ["spaces"] });
        }}
      />
    </section>
  );
}
