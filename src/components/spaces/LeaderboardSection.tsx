import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Award,
  FileText,
  HelpCircle,
  Heart,
  Loader2,
  Lock,
  Sparkles,
  Trophy,
  Users,
} from "lucide-react";
import {
  ApiError,
  getContributionRank,
  getRankFeaturedPosts,
  getSpaceRankDetail,
} from "@/api";
import type {
  ContributorItem,
  PostDetailVO,
  RankedSpaceItem,
  StringID,
} from "@/types";
import { queryKeys } from "@/lib/queryClient";
import { cn, formatCompactCount, getAvatarFallback } from "@/lib/utils";
import { useAuthStore, useSpaceStore } from "@/stores";
import {
  Avatar,
  AvatarFallback,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
} from "@/components/ui";
import { RankRulesDialog } from "./RankRulesDialog";

type RankTabKey = "spaces" | "creators" | "featured";

/** 生成含当前月在内的最近 6 个月选项（YYYY-MM，倒序） */
function buildRecentMonths(count = 6): string[] {
  const now = new Date();
  const list: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    list.push(`${y}-${m}`);
  }
  return list;
}

/** 将 YYYY-MM 格式化为中文展示「2026年12月」 */
function formatMonthZh(month: string): string {
  const [y, m] = month.split("-");
  if (!y || !m) {
    return month;
  }
  return `${y}年${Number(m)}月`;
}

/** 提取月份简称「12月」 */
function formatShortMonthZh(month: string): string {
  const parts = month.split("-");
  if (parts.length < 2) {
    return month;
  }
  return `${Number(parts[1])}月`;
}

/** 优先提取后端记录主键 id（GET /api/v1/community/posts/:id 仅接受记录主键 id） */
function resolvePostPrimaryId(post: {
  id?: StringID;
  post_id?: StringID;
}): StringID {
  if (post.id && post.id !== "0") {
    return post.id;
  }
  return post.post_id ?? "";
}

/** 提取榜单精选帖真实可渲染缩略图（排除纯文字帖与 text:// 等非 HTTP 协议占位符） */
function resolveFeaturedThumb(post: PostDetailVO): string | null {
  if (post.post_type === 2) {
    return null;
  }
  const candidates = [post.cover_image_url, post.cover_url];
  for (const raw of candidates) {
    if (raw && /^https?:\/\//i.test(raw.trim())) {
      return raw;
    }
  }
  return null;
}

/** 领奖台 Top 1/2/3 克制金属色徽章配置 */
const PODIUM_STYLES = [
  {
    rank: 1,
    badgeClass: "bg-[#FEF3C7] text-[#B45309]",
    accentBar: "bg-[#F59E0B]",
  },
  {
    rank: 2,
    badgeClass: "bg-[#F1F5F9] text-[#475569]",
    accentBar: "bg-[#94A3B8]",
  },
  {
    rank: 3,
    badgeClass: "bg-[#FFEDD5] text-[#C2410C]",
    accentBar: "bg-[#D97706]",
  },
] as const;

export interface LeaderboardSectionProps {
  highlighted?: boolean;
}

/** Screen 4 上半区：社区月度贡献榜（V2 纯白通栏 + #EFF1F3 极细分割线 + #F7F8FA 柔和明细面板） */
export function LeaderboardSection({
  highlighted = false,
}: LeaderboardSectionProps) {
  const { isAuthenticated, user, openAuthModal } = useAuthStore();
  const { spaces, currentSpaceId } = useSpaceStore();

  const fallbackMonths = useMemo(() => buildRecentMonths(6), []);
  const [selectedMonth, setSelectedMonth] = useState<string>(fallbackMonths[0]);
  const [activeTab, setActiveTab] = useState<RankTabKey>("spaces");
  const [selectedSpaceId, setSelectedSpaceId] = useState<StringID>("");
  const [rulesOpen, setRulesOpen] = useState(false);

  // 分页累积：创作者明细与精选帖
  const [extraContributors, setExtraContributors] = useState<ContributorItem[]>([]);
  const [contribCursor, setContribCursor] = useState<string | null>(null);
  const [loadingMoreContrib, setLoadingMoreContrib] = useState(false);

  const [extraFeaturedPosts, setExtraFeaturedPosts] = useState<PostDetailVO[]>([]);
  const [featuredCursor, setFeaturedCursor] = useState<string | null>(null);
  const [loadingMoreFeatured, setLoadingMoreFeatured] = useState(false);

  // 拉取月度贡献总榜
  const rankQuery = useQuery({
    queryKey: queryKeys.contributionRank(selectedMonth, currentSpaceId),
    queryFn: () =>
      getContributionRank({
        month: selectedMonth,
        spaceId: currentSpaceId ?? undefined,
      }),
    enabled: isAuthenticated,
    retry: false,
  });

  // 月份候选：优先使用后端返回月份列表，同时兜底近 6 个月
  const monthOptions = useMemo(() => {
    const serverMonths = rankQuery.data?.months ?? [];
    if (serverMonths.length > 0) {
      return serverMonths.slice(0, 6);
    }
    return fallbackMonths;
  }, [fallbackMonths, rankQuery.data?.months]);

  // 后端返回可选月份不包含当前默认月时自动校正到最新可用月
  useEffect(() => {
    const serverMonths = rankQuery.data?.months;
    if (serverMonths?.length && !serverMonths.includes(selectedMonth)) {
      setSelectedMonth(serverMonths[0]);
    }
  }, [rankQuery.data?.months, selectedMonth]);

  // 构建空间 ID -> slug/name 索引
  const spaceLookup = useMemo(() => {
    const map = new Map<StringID, { name: string; slug: string }>();
    for (const s of spaces) {
      map.set(s.space_id, { name: s.name, slug: s.slug });
    }
    return map;
  }, [spaces]);

  const topSpaces = rankQuery.data?.top_spaces ?? [];
  const mySpace = rankQuery.data?.my_space ?? null;

  const selectableSpaces = useMemo(() => {
    const list: Array<{ id: StringID; name: string; score: number }> = [];
    for (const item of topSpaces) {
      list.push({
        id: item.space_id,
        name:
          item.space_name ||
          spaceLookup.get(item.space_id)?.name ||
          `空间 #${item.space_id}`,
        score: item.score,
      });
    }
    if (
      mySpace &&
      mySpace.space_id &&
      !list.some((s) => s.id === mySpace.space_id)
    ) {
      list.push({
        id: mySpace.space_id,
        name:
          mySpace.space_name ||
          spaceLookup.get(mySpace.space_id)?.name ||
          "我的空间",
        score: mySpace.score,
      });
    }
    return list;
  }, [mySpace, spaceLookup, topSpaces]);

  // 自动选中默认展示明细的空间（优先 Top 1，其次我的空间，最后当前激活空间）
  useEffect(() => {
    if (selectableSpaces.length === 0) {
      if (currentSpaceId && !selectedSpaceId) {
        setSelectedSpaceId(currentSpaceId);
      }
      return;
    }
    if (!selectableSpaces.some((item) => item.id === selectedSpaceId)) {
      setSelectedSpaceId(selectableSpaces[0].id);
    }
  }, [currentSpaceId, selectableSpaces, selectedSpaceId]);

  // 切换月份或空间时重置分页累积状态
  useEffect(() => {
    setExtraContributors([]);
    setContribCursor(null);
    setExtraFeaturedPosts([]);
    setFeaturedCursor(null);
  }, [selectedMonth, selectedSpaceId]);

  const effectiveSpaceId =
    selectedSpaceId ||
    selectableSpaces[0]?.id ||
    currentSpaceId ||
    user?.primary_space_id ||
    "";

  // 查询当前选中空间的当月贡献明细
  const detailQuery = useQuery({
    queryKey: queryKeys.spaceRankDetail(effectiveSpaceId, selectedMonth),
    queryFn: () =>
      getSpaceRankDetail({
        space_id: effectiveSpaceId,
        month: selectedMonth,
        size: 10,
      }),
    enabled: isAuthenticated && Boolean(effectiveSpaceId),
    retry: false,
  });

  // 查询当前选中空间的当月精选帖子
  const featuredPostsQuery = useQuery({
    queryKey: queryKeys.rankFeaturedPosts(effectiveSpaceId, selectedMonth),
    queryFn: () =>
      getRankFeaturedPosts({
        space_id: effectiveSpaceId,
        month: selectedMonth,
        size: 10,
      }),
    enabled: isAuthenticated && Boolean(effectiveSpaceId),
    retry: false,
  });

  const allContributors = useMemo(() => {
    const firstPage = detailQuery.data?.creators ?? [];
    if (extraContributors.length === 0) {
      return firstPage;
    }
    const seen = new Set(firstPage.map((c) => c.creator_id));
    return [
      ...firstPage,
      ...extraContributors.filter((c) => !seen.has(c.creator_id)),
    ];
  }, [detailQuery.data?.creators, extraContributors]);

  const activeContribNextCursor =
    extraContributors.length > 0
      ? contribCursor
      : (detailQuery.data?.next_cursor ?? null);

  const allFeaturedPosts = useMemo(() => {
    const firstPage = featuredPostsQuery.data?.list ?? [];
    if (extraFeaturedPosts.length === 0) {
      return firstPage;
    }
    const seen = new Set(firstPage.map((p) => resolvePostPrimaryId(p)));
    return [
      ...firstPage,
      ...extraFeaturedPosts.filter((p) => !seen.has(resolvePostPrimaryId(p))),
    ];
  }, [extraFeaturedPosts, featuredPostsQuery.data?.list]);

  const activeFeaturedNextCursor =
    extraFeaturedPosts.length > 0
      ? featuredCursor
      : (featuredPostsQuery.data?.next_cursor ?? null);

  const handleLoadMoreContributors = async () => {
    if (!effectiveSpaceId || !activeContribNextCursor || loadingMoreContrib) {
      return;
    }
    setLoadingMoreContrib(true);
    try {
      const next = await getSpaceRankDetail({
        space_id: effectiveSpaceId,
        month: selectedMonth,
        cursor: activeContribNextCursor,
        size: 10,
      });
      setExtraContributors((prev) => [...prev, ...(next.creators ?? [])]);
      setContribCursor(next.next_cursor ?? null);
    } finally {
      setLoadingMoreContrib(false);
    }
  };

  const handleLoadMoreFeatured = async () => {
    if (!effectiveSpaceId || !activeFeaturedNextCursor || loadingMoreFeatured) {
      return;
    }
    setLoadingMoreFeatured(true);
    try {
      const next = await getRankFeaturedPosts({
        space_id: effectiveSpaceId,
        month: selectedMonth,
        cursor: activeFeaturedNextCursor,
        size: 10,
      });
      setExtraFeaturedPosts((prev) => [...prev, ...(next.list ?? [])]);
      setFeaturedCursor(next.next_cursor ?? null);
    } finally {
      setLoadingMoreFeatured(false);
    }
  };

  const isAuthRequired =
    !isAuthenticated ||
    (rankQuery.error instanceof ApiError && rankQuery.error.isUnauthorized);

  const selectedSpaceName =
    detailQuery.data?.space_name ||
    selectableSpaces.find((s) => s.id === effectiveSpaceId)?.name ||
    spaceLookup.get(effectiveSpaceId)?.name ||
    "当前空间";

  const podiumTop3: RankedSpaceItem[] = topSpaces.slice(0, 3);
  const restRankedSpaces: RankedSpaceItem[] = topSpaces.slice(3);
  const mySpaceOutsideTop3 =
    mySpace &&
    mySpace.space_id &&
    !topSpaces.some((s) => s.space_id === mySpace.space_id);

  const rankStatus = rankQuery.data?.status;
  const maxContributorScore = Math.max(
    1,
    ...allContributors.map((c) => c.score),
  );

  return (
    <section
      id="section-leaderboard"
      className={cn(highlighted && "scroll-mt-4")}
    >
      {/* 顶栏：标题 + 月份切换 + 积分规则 */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-5 sm:px-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[20px] font-bold tracking-tight text-[#0F1419]">
            社区月度贡献榜
          </h1>
          <Select value={selectedMonth} onValueChange={setSelectedMonth}>
            <SelectTrigger className="h-8 w-[126px] rounded-full border-transparent bg-[#F7F8FA] px-3 text-[12px] font-medium text-[#0F1419] hover:bg-[#EFF1F3]">
              <SelectValue>{formatMonthZh(selectedMonth)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {monthOptions.map((m) => (
                <SelectItem key={m} value={m}>
                  {formatMonthZh(m)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {rankQuery.data?.revised && (
            <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-medium text-[#B45309]">
              数据已校正
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setRulesOpen(true)}
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-3.5 text-[12px] font-medium text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          积分规则
        </button>
      </div>

      {/* 极简下划线维度 Tabs */}
      <div className="border-b border-[#EFF1F3] px-5 sm:px-6">
        <div
          role="tablist"
          aria-label="榜单维度切换"
          className="flex items-center gap-6"
        >
          {(
            [
              { key: "spaces", label: "空间榜" },
              { key: "creators", label: "创作者榜" },
              { key: "featured", label: "本月精选内容" },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  "relative py-3 text-[14px] transition-colors focus:outline-none",
                  active
                    ? "font-bold text-[#0F1419]"
                    : "font-medium text-[#536471] hover:text-[#0F1419]",
                )}
              >
                {tab.label}
                {active && (
                  <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[#2563EB]" />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 榜单主体区 */}
      <div className="px-5 py-5 sm:px-6">
        {isAuthRequired ? (
          <div className="flex flex-col items-center justify-center rounded-[16px] bg-[#F7F8FA] px-6 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#F59E0B]">
              <Trophy className="h-5 w-5" />
            </span>
            <h2 className="mt-3.5 text-[16px] font-semibold text-[#0F1419]">
              登录后查看 {formatMonthZh(selectedMonth)} 社区月度贡献榜
            </h2>
            <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-[#536471]">
              查看当月活跃空间排行、创作者贡献明细及本月精选推荐；下方公开圈子广场可直接浏览。
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() =>
                  openAuthModal({
                    tab: "login",
                    reason: "登录后即可查看月度贡献榜与空间积分明细",
                  })
                }
                className="inline-flex h-9 items-center justify-center rounded-full bg-[#0F1419] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[#272C30]"
              >
                登录查看榜单
              </button>
              <button
                type="button"
                onClick={() => setRulesOpen(true)}
                className="inline-flex h-9 items-center justify-center rounded-full border border-[#E5E7EB] bg-white px-4 text-[13px] font-medium text-[#536471] transition-colors hover:text-[#0F1419]"
              >
                了解积分规则
              </button>
            </div>
          </div>
        ) : rankQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_290px]">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} className="h-[210px] rounded-[14px]" />
              ))}
            </div>
            <Skeleton className="h-[240px] rounded-[16px]" />
          </div>
        ) : rankQuery.isError ? (
          <div className="rounded-[16px] bg-[#F7F8FA] p-8 text-center">
            <p className="text-[14px] font-semibold text-[#0F1419]">
              暂时无法获取 {formatMonthZh(selectedMonth)} 贡献榜数据
            </p>
            <p className="mt-1 text-[12px] text-[#536471]">
              {rankQuery.error instanceof ApiError
                ? rankQuery.error.message
                : "请稍后重试"}
            </p>
            <button
              type="button"
              className="mt-4 inline-flex h-8 items-center justify-center rounded-full border border-[#E5E7EB] bg-white px-4 text-[12px] font-medium text-[#0F1419] hover:bg-[#F7F8FA]"
              onClick={() => void rankQuery.refetch()}
            >
              重新加载
            </button>
          </div>
        ) : activeTab === "spaces" ? (
          /* ==================== Tab 1：空间榜（Top 3 + 其余排名 + 右侧柔和明细面板） ==================== */
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="space-y-4">
              {podiumTop3.length === 0 ? (
                <div className="flex flex-col items-center justify-center rounded-[16px] bg-[#F7F8FA] px-6 py-12 text-center">
                  <Trophy className="h-7 w-7 text-[#CBD5E1]" />
                  <p className="mt-3 text-[14px] font-semibold text-[#0F1419]">
                    {rankStatus === "PENDING_FIRST_BATCH"
                      ? `${formatMonthZh(selectedMonth)} 首批榜单正在统计中`
                      : `${formatMonthZh(selectedMonth)} 暂无空间上榜快照`}
                  </p>
                  <p className="mt-1 text-[12px] text-[#536471]">
                    发布优质动态或参与讨论即可为所属空间累计积分，也可以切换月份查看历史记录。
                  </p>
                  {mySpace && (
                    <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-[12px]">
                      <span className="text-[#8B98A5]">我的空间：</span>
                      <span className="font-semibold text-[#0F1419]">
                        {mySpace.space_name ||
                          spaceLookup.get(mySpace.space_id)?.name ||
                          "默认空间"}
                      </span>
                      <span className="font-semibold text-[#2563EB] tabular-nums">
                        {mySpace.score.toLocaleString()} 分
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {podiumTop3.map((item, idx) => {
                    const style = PODIUM_STYLES[idx] ?? PODIUM_STYLES[2];
                    const isSelected = effectiveSpaceId === item.space_id;
                    const isCurrentOrMine =
                      item.space_id === currentSpaceId ||
                      item.space_id === mySpace?.space_id ||
                      item.space_id === user?.primary_space_id;
                    const slug = spaceLookup.get(item.space_id)?.slug;
                    const displayName =
                      item.space_name ||
                      spaceLookup.get(item.space_id)?.name ||
                      `空间 #${item.space_id}`;

                    return (
                      <button
                        key={item.space_id}
                        type="button"
                        onClick={() => setSelectedSpaceId(item.space_id)}
                        className={cn(
                          "group relative flex flex-col items-start overflow-hidden rounded-[14px] border p-4 text-left transition-colors focus:outline-none",
                          isSelected
                            ? "border-[#2563EB] bg-[#2563EB]/[0.02]"
                            : "border-[#EFF1F3] bg-white hover:border-[#D1D5DB]",
                        )}
                      >
                        <span
                          className={cn(
                            "absolute inset-x-0 top-0 h-[3px]",
                            style.accentBar,
                          )}
                        />

                        <div className="flex w-full items-center justify-between gap-2 pt-0.5">
                          <span
                            className={cn(
                              "inline-flex h-6 min-w-[30px] items-center justify-center rounded-full px-2 text-[12px] font-bold tabular-nums",
                              style.badgeClass,
                            )}
                          >
                            #{item.rank || idx + 1}
                          </span>
                          {isCurrentOrMine && (
                            <span className="rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[10px] font-semibold text-[#2563EB]">
                              当前所在
                            </span>
                          )}
                        </div>

                        <h3 className="mt-3 line-clamp-1 text-[15px] font-bold text-[#0F1419]">
                          {displayName}
                        </h3>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-[#8B98A5]">
                          @{slug || `space-${item.space_id}`}
                        </p>

                        <div className="mt-4 flex items-baseline gap-1">
                          <span className="text-[28px] font-extrabold leading-none tracking-tight text-[#0F1419] tabular-nums">
                            {item.score.toLocaleString()}
                          </span>
                          <span className="text-[12px] font-medium text-[#8B98A5]">
                            分
                          </span>
                        </div>

                        <p className="mt-2 text-[12px] text-[#536471] tabular-nums">
                          {item.creator_count} 位贡献成员
                          {isSelected && detailQuery.data
                            ? ` · 精选 ${detailQuery.data.featured_post_count}`
                            : ""}
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* 其余排名行 + 我的空间横条 */}
              {(restRankedSpaces.length > 0 || mySpaceOutsideTop3) && (
                <div className="divide-y divide-[#EFF1F3] overflow-hidden rounded-[14px] border border-[#EFF1F3] bg-white">
                  {restRankedSpaces.map((item) => {
                    const active = effectiveSpaceId === item.space_id;
                    return (
                      <button
                        key={item.space_id}
                        type="button"
                        onClick={() => setSelectedSpaceId(item.space_id)}
                        className={cn(
                          "flex w-full items-center justify-between px-4 py-3 text-left text-[14px] transition-colors",
                          active
                            ? "bg-[#EFF6FF]/50"
                            : "bg-white hover:bg-[#F7F8FA]",
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-5 text-center text-[13px] font-semibold text-[#8B98A5] tabular-nums">
                            {item.rank}
                          </span>
                          <span className="font-semibold text-[#0F1419]">
                            {item.space_name}
                          </span>
                          <span className="text-[12px] text-[#8B98A5]">
                            {item.creator_count} 位贡献者
                          </span>
                        </div>
                        <span className="font-semibold text-[#0F1419] tabular-nums">
                          {item.score.toLocaleString()} 分
                        </span>
                      </button>
                    );
                  })}

                  {mySpaceOutsideTop3 && mySpace && (
                    <button
                      type="button"
                      onClick={() => setSelectedSpaceId(mySpace.space_id)}
                      className={cn(
                        "flex w-full items-center justify-between px-4 py-3 text-left text-[14px] transition-colors",
                        effectiveSpaceId === mySpace.space_id
                          ? "bg-[#EFF6FF]/60"
                          : "bg-[#F7F8FA]/70 hover:bg-[#EFF6FF]/40",
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-full bg-[#2563EB] px-2 py-0.5 text-[11px] font-semibold text-white">
                          我的空间
                        </span>
                        <span className="font-semibold text-[#0F1419]">
                          {mySpace.space_name ||
                            spaceLookup.get(mySpace.space_id)?.name ||
                            `空间 #${mySpace.space_id}`}
                        </span>
                        <span className="hidden text-[12px] text-[#8B98A5] sm:inline">
                          查看当月明细
                        </span>
                      </div>
                      <span className="font-bold text-[#2563EB] tabular-nums">
                        {mySpace.score.toLocaleString()} 分
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* 右侧柔和无边框空间明细面板 */}
            <SpaceDetailPanel
              month={selectedMonth}
              spaceName={selectedSpaceName}
              detailLoading={detailQuery.isLoading}
              detailError={detailQuery.error}
              score={detailQuery.data?.score}
              featuredPostCount={detailQuery.data?.featured_post_count}
              contributors={allContributors}
              hasMoreContributors={Boolean(activeContribNextCursor)}
              loadingMoreContributors={loadingMoreContrib}
              onLoadMoreContributors={handleLoadMoreContributors}
              featuredPosts={allFeaturedPosts}
              featuredLoading={featuredPostsQuery.isLoading}
            />
          </div>
        ) : activeTab === "creators" ? (
          /* ==================== Tab 2：创作者榜 ==================== */
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[16px] font-bold text-[#0F1419]">
                  {selectedSpaceName} · {formatShortMonthZh(selectedMonth)}创作者榜
                </h2>
                <p className="mt-0.5 text-[12px] text-[#8B98A5]">
                  按当月有效发帖、精选动态与优质评论累计贡献分排序
                </p>
              </div>
              {selectableSpaces.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectableSpaces.map((sp) => {
                    const active = effectiveSpaceId === sp.id;
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => setSelectedSpaceId(sp.id)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-[12px] font-medium transition-colors",
                          active
                            ? "border-[#0F1419] bg-[#0F1419] text-white"
                            : "border-[#E5E7EB] bg-white text-[#536471] hover:border-[#CBD5E1] hover:text-[#0F1419]",
                        )}
                      >
                        {sp.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {detailQuery.isLoading ? (
              <div className="space-y-2.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-[12px]" />
                ))}
              </div>
            ) : detailQuery.isError ? (
              <div className="rounded-[14px] bg-[#F7F8FA] p-8 text-center text-[13px] text-[#536471]">
                {detailQuery.error instanceof ApiError &&
                detailQuery.error.status === 403
                  ? "仅支持查看当月 Top 3 空间或本人所在空间的创作者明细"
                  : detailQuery.error instanceof ApiError
                    ? detailQuery.error.message
                    : "加载创作者明细失败"}
              </div>
            ) : allContributors.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-[#536471]">
                <Users className="mx-auto mb-2 h-8 w-8 text-[#CBD5E1]" />
                {formatMonthZh(selectedMonth)} 该空间暂无创作者贡献记录
              </div>
            ) : (
              <div className="divide-y divide-[#EFF1F3] rounded-[14px] border border-[#EFF1F3] bg-white">
                {allContributors.map((creator) => {
                  const ratio = Math.max(
                    8,
                    Math.round((creator.score / maxContributorScore) * 100),
                  );
                  return (
                    <div
                      key={`${creator.creator_id}_${creator.rank}`}
                      className="flex items-center gap-3.5 px-4 py-3.5"
                    >
                      <span
                        className={cn(
                          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold tabular-nums",
                          creator.rank === 1
                            ? "bg-[#FEF3C7] text-[#B45309]"
                            : creator.rank === 2
                              ? "bg-[#F1F5F9] text-[#475569]"
                              : creator.rank === 3
                                ? "bg-[#FFEDD5] text-[#C2410C]"
                                : "text-[#8B98A5]",
                        )}
                      >
                        {creator.rank}
                      </span>
                      <Avatar className="h-9 w-9 shrink-0 border border-[#EFF1F3]">
                        <AvatarFallback className="bg-[#F7F8FA] text-xs font-semibold text-[#0F1419]">
                          {getAvatarFallback(creator.creator_name)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[14px] font-semibold text-[#0F1419]">
                            {creator.creator_name || `创作者 #${creator.creator_id}`}
                          </span>
                          <span className="shrink-0 text-[13px] font-bold text-[#D97706] tabular-nums">
                            +{creator.score} 分
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F1F3F5]">
                          <div
                            className="h-full rounded-full bg-[#2563EB]"
                            style={{ width: `${ratio}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}

                {activeContribNextCursor && (
                  <div className="py-4 text-center">
                    <button
                      type="button"
                      disabled={loadingMoreContrib}
                      onClick={() => void handleLoadMoreContributors()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-4 text-[12px] font-medium text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419] disabled:opacity-50"
                    >
                      {loadingMoreContrib && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      加载更多创作者
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          /* ==================== Tab 3：本月精选内容 ==================== */
          <div>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#F59E0B]" />
                <h2 className="text-[16px] font-bold text-[#0F1419]">
                  {featuredPostsQuery.data?.space_name || selectedSpaceName} ·{" "}
                  {formatShortMonthZh(selectedMonth)}精选内容
                </h2>
                {featuredPostsQuery.data?.total !== undefined && (
                  <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[11px] font-medium text-[#B45309] tabular-nums">
                    共 {featuredPostsQuery.data.total} 篇
                  </span>
                )}
              </div>
              {selectableSpaces.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectableSpaces.map((sp) => {
                    const active = effectiveSpaceId === sp.id;
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => setSelectedSpaceId(sp.id)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-[12px] font-medium transition-colors",
                          active
                            ? "border-[#0F1419] bg-[#0F1419] text-white"
                            : "border-[#E5E7EB] bg-white text-[#536471] hover:border-[#CBD5E1] hover:text-[#0F1419]",
                        )}
                      >
                        {sp.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {featuredPostsQuery.isLoading ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-28 rounded-[14px]" />
                ))}
              </div>
            ) : featuredPostsQuery.isError ? (
              <div className="rounded-[14px] bg-[#F7F8FA] py-10 text-center text-[13px] text-[#536471]">
                加载精选帖子失败：
                {featuredPostsQuery.error instanceof ApiError
                  ? featuredPostsQuery.error.message
                  : "请稍后重试"}
              </div>
            ) : allFeaturedPosts.length === 0 ? (
              <div className="py-12 text-center text-[13px] text-[#536471]">
                <Award className="mx-auto mb-2 h-8 w-8 text-[#CBD5E1]" />
                {formatMonthZh(selectedMonth)} 该空间暂未收录精选内容
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {allFeaturedPosts.map((post) => {
                    const postId = resolvePostPrimaryId(post);
                    const thumb = resolveFeaturedThumb(post);
                    return (
                      <Link
                        key={postId}
                        to={`/posts/${postId}?scene=featured`}
                        className="group flex gap-3.5 rounded-[14px] border border-[#EFF1F3] bg-white p-3.5 transition-colors hover:border-[#CBD5E1] hover:bg-[#F7F8FA]/50"
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={post.title}
                            className="h-20 w-24 shrink-0 rounded-[10px] border border-[#EFF1F3] object-cover"
                          />
                        ) : (
                          <div className="flex h-20 w-24 shrink-0 items-center justify-center rounded-[10px] bg-[#F7F8FA] text-[#8B98A5]">
                            <FileText className="h-5 w-5" />
                          </div>
                        )}
                        <div className="flex min-w-0 flex-1 flex-col justify-between">
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="line-clamp-1 text-[14px] font-semibold text-[#0F1419] group-hover:text-[#2563EB]">
                                {post.title}
                              </h3>
                              <ArrowUpRight className="h-4 w-4 shrink-0 text-[#8B98A5] transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-[#2563EB]" />
                            </div>
                            <p className="mt-1 line-clamp-2 text-[12px] leading-relaxed text-[#536471]">
                              {post.summary || post.content}
                            </p>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[12px] text-[#8B98A5]">
                            <span className="truncate">
                              {post.author?.displayName ||
                                post.source_author ||
                                "社区创作者"}
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Heart className="h-3 w-3 text-[#F43F5E]" />
                              {formatCompactCount(post.display_like_count)}
                            </span>
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>

                {activeFeaturedNextCursor && (
                  <div className="text-center">
                    <button
                      type="button"
                      disabled={loadingMoreFeatured}
                      onClick={() => void handleLoadMoreFeatured()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-4 text-[12px] font-medium text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419] disabled:opacity-50"
                    >
                      {loadingMoreFeatured && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      加载更多精选内容
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 积分规则弹窗 */}
      <RankRulesDialog open={rulesOpen} onOpenChange={setRulesOpen} />
    </section>
  );
}

/** 右侧「空间当月贡献明细」柔和无边框面板（#F7F8FA） */
function SpaceDetailPanel({
  month,
  spaceName,
  detailLoading,
  detailError,
  score,
  featuredPostCount,
  contributors,
  hasMoreContributors,
  loadingMoreContributors,
  onLoadMoreContributors,
  featuredPosts,
  featuredLoading,
}: {
  month: string;
  spaceName: string;
  detailLoading: boolean;
  detailError: unknown;
  score?: number;
  featuredPostCount?: number;
  contributors: ContributorItem[];
  hasMoreContributors: boolean;
  loadingMoreContributors: boolean;
  onLoadMoreContributors: () => Promise<void>;
  featuredPosts: PostDetailVO[];
  featuredLoading: boolean;
}) {
  const isForbidden =
    detailError instanceof ApiError && detailError.status === 403;

  return (
    <div className="flex flex-col rounded-[16px] bg-[#F7F8FA] p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[14px] font-bold text-[#0F1419]">
          {spaceName} · {formatShortMonthZh(month)}明细
        </h3>
        {featuredPostCount !== undefined && featuredPostCount > 0 && (
          <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#B45309] tabular-nums">
            精选 {featuredPostCount}
          </span>
        )}
      </div>

      {/* 创作者积分列表 */}
      <div className="mt-3.5">
        {detailLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-8 w-full rounded-lg bg-white" />
            <Skeleton className="h-8 w-full rounded-lg bg-white" />
            <Skeleton className="h-8 w-full rounded-lg bg-white" />
          </div>
        ) : isForbidden ? (
          <div className="flex flex-col items-center justify-center rounded-[12px] bg-white px-3 py-6 text-center">
            <Lock className="h-4 w-4 text-[#8B98A5]" />
            <p className="mt-2 text-[12px] text-[#536471]">
              仅支持查看当月前三或本人所在空间的贡献明细
            </p>
          </div>
        ) : contributors.length === 0 ? (
          <div className="rounded-[12px] bg-white px-3 py-5 text-center text-[12px] text-[#8B98A5]">
            {score === 0 ? "该空间本月暂未产生贡献积分" : "暂无成员贡献明细"}
          </div>
        ) : (
          <div className="space-y-2.5">
            {contributors.slice(0, 5).map((item) => (
              <div
                key={`${item.creator_id}_${item.rank}`}
                className="flex items-center justify-between gap-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar className="h-7 w-7 shrink-0 border border-[#EFF1F3]">
                    <AvatarFallback className="bg-white text-[11px] font-semibold text-[#0F1419]">
                      {getAvatarFallback(item.creator_name)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="truncate text-[13px] font-medium text-[#0F1419]">
                    {item.creator_name || `成员 #${item.creator_id}`}
                  </span>
                </div>
                <span className="shrink-0 text-[13px] font-semibold text-[#D97706] tabular-nums">
                  +{item.score}分
                </span>
              </div>
            ))}

            {hasMoreContributors && (
              <button
                type="button"
                disabled={loadingMoreContributors}
                onClick={() => void onLoadMoreContributors()}
                className="mt-1 text-[12px] font-medium text-[#2563EB] hover:underline"
              >
                {loadingMoreContributors ? "加载中..." : "查看更多贡献者 ›"}
              </button>
            )}
          </div>
        )}
      </div>

      {/* 底部：精选帖子推荐列表（严格使用 resolvePostPrimaryId 防 404） */}
      <div className="mt-4 border-t border-[#EFF1F3] pt-3.5">
        <p className="mb-2 text-[12px] font-semibold text-[#536471]">
          精选帖子推荐
        </p>
        {featuredLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-5 w-full bg-white" />
            <Skeleton className="h-5 w-4/5 bg-white" />
          </div>
        ) : featuredPosts.length === 0 ? (
          <p className="text-[12px] text-[#8B98A5]">暂无当月精选推荐</p>
        ) : (
          <div className="space-y-2">
            {featuredPosts.slice(0, 3).map((post) => {
              const postId = resolvePostPrimaryId(post);
              return (
                <Link
                  key={postId}
                  to={`/posts/${postId}?scene=featured`}
                  className="group flex items-center gap-1.5 text-[12px] font-medium text-[#2563EB] transition-colors hover:text-[#1D4ED8]"
                >
                  <FileText className="h-3.5 w-3.5 shrink-0 text-[#8B98A5] group-hover:text-[#2563EB]" />
                  <span className="line-clamp-1 flex-1">{post.title}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-75" />
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
