import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Check,
  ChevronRight,
  Clock,
  Compass,
  Globe,
  Lock,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import type { BrowseDurationResult, StringID } from "@/types";
import { getContributionRank } from "@/api";
import { queryKeys } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { useAuthStore, useSpaceStore } from "@/stores";
import { Skeleton } from "@/components/ui";

export interface FeedRightRailProps {
  /** 搜索关键词（受控，支持即时本地过滤时间流） */
  searchKeyword: string;
  /** 搜索关键词更新回调 */
  onSearchChange: (value: string) => void;
  /** 切换空间回调：由 FeedPage 统一触发 spaceStore 更新与 Feed 刷新 */
  onSelectSpace: (spaceId: StringID) => void;
  /** 可选每日浏览时长门禁状态（门禁未开启时不渲染） */
  browseDuration?: BrowseDurationResult;
}

/** 将 YYYY-MM 格式的榜单月份转为简洁中文月份（如 12月） */
function formatRankMonthHeading(month?: string): string {
  if (month) {
    const match = month.match(/(\d{1,2})$/);
    if (match) {
      return `${Number.parseInt(match[1], 10)}月活跃榜`;
    }
  }
  return `${new Date().getMonth() + 1}月活跃榜`;
}

/**
 * V2 首页右侧 290px 轻发现栏：
 * - 圆角灰底搜索框（支持本地实时关键词过滤与一键清除）
 * - 我的圈子（#F7F8FA 柔和无框卡片，点击即切换 X-Space-Id）
 * - 月度活跃榜（微博热搜式极简序号列表）
 * - 一行轻提示投稿线索卡
 */
export function FeedRightRail({
  searchKeyword,
  onSearchChange,
  onSelectSpace,
  browseDuration,
}: FeedRightRailProps) {
  const navigate = useNavigate();
  const { isAuthenticated, openAuthModal } = useAuthStore();
  const { spaces, currentSpaceId, getCurrentSpace } = useSpaceStore();

  const currentSpace = getCurrentSpace();

  // 仅登录态拉取月度活跃榜 Top 3，避免游客触发 401
  const rankQuery = useQuery({
    queryKey: queryKeys.contributionRank(undefined, currentSpaceId),
    queryFn: () =>
      getContributionRank({ spaceId: currentSpaceId ?? undefined }),
    enabled: isAuthenticated,
    staleTime: 2 * 60 * 1000,
    retry: false,
  });

  const topSpaces = rankQuery.data?.top_spaces?.slice(0, 3) ?? [];
  const rankHeading = formatRankMonthHeading(rankQuery.data?.month);

  // 检查是否需要展示温和的每日浏览时长提示条（门禁默认关闭时不渲染）
  const rawRemaining =
    browseDuration &&
    "remaining_seconds" in browseDuration &&
    typeof (browseDuration as { remaining_seconds?: unknown })
      .remaining_seconds === "number"
      ? (browseDuration as { remaining_seconds: number }).remaining_seconds
      : null;
  const showDurationNotice = Boolean(
    browseDuration &&
      ((rawRemaining !== null && Number.isFinite(rawRemaining)) ||
        (browseDuration.threshold_seconds > 0 &&
          (!browseDuration.allowed || browseDuration.accumulated_seconds > 0))),
  );
  const remainingSeconds =
    rawRemaining !== null && Number.isFinite(rawRemaining)
      ? Math.max(0, rawRemaining)
      : browseDuration
        ? Math.max(
            0,
            browseDuration.threshold_seconds -
              browseDuration.accumulated_seconds,
          )
        : 0;
  const remainingMinutes = Math.ceil(remainingSeconds / 60);

  return (
    <aside
      aria-label="发现与快捷切换"
      className="hidden w-[350px] shrink-0 px-6 py-4 xl:block"
    >
      <div className="sticky top-4 w-[290px] space-y-4">
        {/* 圆角灰底搜索框 */}
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#8B98A5]" />
          <input
            type="text"
            value={searchKeyword}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="搜索帖子、话题或圈子"
            aria-label="搜索帖子、话题或圈子"
            className="h-10 w-full rounded-full border border-transparent bg-[#F2F4F7] pl-10 pr-9 text-[13.5px] text-[#0F1419] placeholder:text-[#8B98A5] transition-all focus:border-[#2563EB]/35 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/10"
          />
          {searchKeyword && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="清除搜索关键词"
              className="absolute right-3 flex h-5 w-5 items-center justify-center rounded-full bg-[#D1D5DB]/70 text-[#536471] transition-colors hover:bg-[#D1D5DB] hover:text-[#0F1419]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* 可选：每日浏览时长温和提示条（门禁未开启时不渲染） */}
        {showDurationNotice && browseDuration && (
          <div
            className={cn(
              "rounded-2xl px-4 py-3 text-xs leading-relaxed",
              browseDuration.allowed
                ? "bg-[#FFFBEB] text-amber-800"
                : "bg-[#FFF1F2] text-[#F43F5E]",
            )}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <Clock className="h-3.5 w-3.5 shrink-0" />
              <span>
                {browseDuration.allowed
                  ? `今日剩余浏览时长约 ${remainingMinutes} 分钟`
                  : "今日频道浏览时长已达上限"}
              </span>
            </div>
          </div>
        )}

        {/* 模块 1：我的圈子 */}
        <section className="rounded-2xl bg-[#F7F8FA] p-4">
          <h2 className="text-[15px] font-bold text-[#0F1419]">我的圈子</h2>

          {spaces.length > 0 ? (
            <ul className="mt-3 space-y-1">
              {spaces.slice(0, 5).map((space, index) => {
                const isSelected =
                  space.space_id === (currentSpace?.space_id ?? currentSpaceId);
                return (
                  <li key={space.space_id}>
                    <button
                      type="button"
                      onClick={() => onSelectSpace(space.space_id)}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-xl px-2 py-2 text-left text-[14px] transition-colors",
                        isSelected
                          ? "bg-white font-semibold text-[#0F1419]"
                          : "font-medium text-[#536471] hover:bg-white/70 hover:text-[#0F1419]",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        {space.visibility === "private" ? (
                          <Lock className="h-4 w-4 shrink-0 text-[#8B98A5]" />
                        ) : index === 0 ? (
                          <Globe className="h-4 w-4 shrink-0 text-[#536471]" />
                        ) : (
                          <Compass className="h-4 w-4 shrink-0 text-[#536471]" />
                        )}
                        <span className="truncate">{space.name}</span>
                      </span>
                      {isSelected && (
                        <Check className="h-4 w-4 shrink-0 text-[#2563EB]" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-2.5 text-xs text-[#8B98A5]">
              当前空间：{currentSpace?.name ?? "公共广场"}
            </p>
          )}

          <div className="mt-2.5 pt-1">
            <Link
              to="/spaces"
              className="inline-flex items-center gap-0.5 text-[13px] font-medium text-[#536471] transition-colors hover:text-[#2563EB]"
            >
              <span>发现更多</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        {/* 模块 2：月度活跃榜（微博热搜式极简序号列表） */}
        <section className="rounded-2xl bg-[#F7F8FA] p-4">
          <h2 className="text-[15px] font-bold text-[#0F1419]">{rankHeading}</h2>

          {isAuthenticated ? (
            rankQuery.isLoading ? (
              <div className="mt-3 space-y-2.5">
                {[1, 2, 3].map((idx) => (
                  <div key={idx} className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <Skeleton className="h-4 w-4 bg-[#E5E7EB]" />
                      <Skeleton className="h-3.5 w-24 bg-[#E5E7EB]" />
                    </div>
                    <Skeleton className="h-3.5 w-10 bg-[#E5E7EB]" />
                  </div>
                ))}
              </div>
            ) : topSpaces.length > 0 ? (
              <ol className="mt-3 space-y-2.5">
                {topSpaces.map((item, idx) => {
                  const rank = item.rank || idx + 1;
                  return (
                    <li
                      key={item.space_id}
                      className="flex items-center justify-between gap-2 text-[14px]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            "w-4 shrink-0 text-center text-[13.5px] font-bold tabular-nums",
                            rank === 1
                              ? "text-[#F43F5E]"
                              : rank === 2
                                ? "text-[#F59E0B]"
                                : rank === 3
                                  ? "text-[#D97706]"
                                  : "text-[#8B98A5]",
                          )}
                        >
                          {rank}
                        </span>
                        <span className="truncate font-medium text-[#0F1419]">
                          {item.space_name}
                        </span>
                      </div>
                      <span className="shrink-0 text-[13px] text-[#8B98A5] tabular-nums">
                        {item.score.toLocaleString()}分
                      </span>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="mt-2.5 text-xs leading-relaxed text-[#8B98A5]">
                本月空间活跃度正在统计中，发布优质动态即可累积活跃分。
              </p>
            )
          ) : (
            <div className="mt-3 space-y-2.5">
              <p className="text-xs leading-relaxed text-[#536471]">
                登录后即可查看本月活跃圈子排行与贡献明细。
              </p>
              <button
                type="button"
                onClick={() =>
                  openAuthModal({
                    tab: "login",
                    reason: "登录后查看本月活跃榜与贡献分",
                  })
                }
                className="inline-flex items-center gap-1 rounded-full bg-[#0F1419] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#272C30]"
              >
                <Sparkles className="h-3 w-3" />
                <span>登录查看</span>
              </button>
            </div>
          )}

          <div className="mt-3 pt-1">
            <Link
              to="/leaderboard"
              className="inline-flex items-center gap-0.5 text-[13px] font-medium text-[#536471] transition-colors hover:text-[#2563EB]"
            >
              <span>完整榜单</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        {/* 模块 3：极简一行投递线索入口 */}
        <button
          type="button"
          onClick={() => navigate("/clues")}
          className="flex w-full items-center justify-between gap-1 rounded-2xl bg-[#F7F8FA] px-4 py-3.5 text-left text-[13px] transition-colors hover:bg-[#EFF1F3]"
        >
          <span className="text-[#0F1419]">
            <span className="font-semibold">有好内容或选题？</span>
            <span className="ml-1 text-[#536471]">投递社区线索</span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-[#8B98A5]" />
        </button>
      </div>
    </aside>
  );
}
