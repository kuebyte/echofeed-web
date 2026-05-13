import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  type InfiniteData,
} from "@tanstack/react-query";
import {
  AlertCircle,
  Compass,
  Loader2,
  RefreshCw,
  RotateCcw,
  Search,
  Tag,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type {
  CommunityScene,
  FeedCard,
  FeedResponse,
  StringID,
} from "@/types";
import {
  ApiError,
  deletePost,
  getBrowseDuration,
  getCommentSummary,
  getEntry,
  getFeed,
  getTagNames,
  recordEntryClick,
  togglePostLike,
  trackPageView,
  trackPostLike,
} from "@/api";
import { queryClient, queryKeys } from "@/lib/queryClient";
import { cn, generateFeedSessionId } from "@/lib/utils";
import { useAuthStore, useSpaceStore } from "@/stores";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Skeleton,
} from "@/components/ui";
import { FeedCardItem } from "@/components/feed/FeedCardItem";
import { FeedRightRail } from "@/components/feed/FeedRightRail";
import { FeedSkeleton } from "@/components/feed/FeedSkeleton";
import { QuickComposer } from "@/components/feed/QuickComposer";
import {
  parseServerLikeCount,
  resolveCardPostId,
  resolvePostAuthorInfo,
} from "@/components/feed/coverStyles";

export interface FeedPageProps {
  /** 频道场景：discover 推荐 / featured 精选 */
  scene?: CommunityScene;
}

const PAGE_SIZE = 12;
const COMMENT_SUMMARY_BATCH_SIZE = 50;

/** 按上限 50 个帖子 ID 分批拉取评论数摘要，返回 postId -> 公开评论数映射 */
async function fetchCommentSummaryMap(
  postIds: StringID[],
  scene: CommunityScene,
): Promise<Record<StringID, number>> {
  const result: Record<StringID, number> = {};
  if (postIds.length === 0) {
    return result;
  }

  const chunks: StringID[][] = [];
  for (let i = 0; i < postIds.length; i += COMMENT_SUMMARY_BATCH_SIZE) {
    chunks.push(postIds.slice(i, i + COMMENT_SUMMARY_BATCH_SIZE));
  }

  const responses = await Promise.all(
    chunks.map((chunk) => getCommentSummary(chunk, scene)),
  );
  for (const res of responses) {
    for (const item of res?.items ?? []) {
      result[item.postId] = item.publicCommentCount ?? item.publicCount ?? 0;
    }
  }
  return result;
}

/** V2 单列微博/即刻风首页时间流：居中 640px 主栏 + 右侧 290px 轻发现栏 */
export function FeedPage({ scene = "discover" }: FeedPageProps) {
  const navigate = useNavigate();
  const { isAuthenticated, requireAuth } = useAuthStore();
  const { currentSpaceId, setCurrentSpaceId, spaces } = useSpaceStore();

  // 按“频道 + 空间”维度维护稳定 session_id，避免切换场景产生竞态请求
  const scopeKey = `${scene}:${currentSpaceId ?? ""}`;
  const [sessionByScope, setSessionByScope] = useState<Record<string, string>>(
    () => ({
      [scopeKey]: generateFeedSessionId(
        scene === "featured" ? "feat" : "disc",
      ),
    }),
  );

  // 若切换到尚未分配 session 的新作用域，立刻同步兜底生成
  const fallbackSessionRef = useRef<Map<string, string>>(new Map());
  const sessionId = useMemo(() => {
    if (sessionByScope[scopeKey]) {
      return sessionByScope[scopeKey];
    }
    const cached = fallbackSessionRef.current.get(scopeKey);
    if (cached) {
      return cached;
    }
    const created = generateFeedSessionId(
      scene === "featured" ? "feat" : "disc",
    );
    fallbackSessionRef.current.set(scopeKey, created);
    return created;
  }, [scene, scopeKey, sessionByScope]);

  // 记录后端首页返回的权威 session_id，翻页时严格复用确保零重复去重
  const serverSessionRef = useRef<Map<string, string>>(new Map());

  const [selectedFilter, setSelectedFilter] = useState<{
    kind: "category" | "tag";
    id: StringID;
    name?: string;
  } | null>(null);
  const [searchKeyword, setSearchKeyword] = useState("");
  const [likingIds, setLikingIds] = useState<Set<StringID>>(() => new Set());
  const [deleteTargetCard, setDeleteTargetCard] = useState<FeedCard | null>(
    null,
  );
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  // 切换频道时重置标签筛选与搜索词
  useEffect(() => {
    setSelectedFilter(null);
    setSearchKeyword("");
  }, [scene]);

  // 进入首页、切换频道或点击“换一批”时上报页面浏览埋点（post_id 固定 "0"）
  useEffect(() => {
    trackPageView(scene, sessionId);
  }, [scene, sessionId]);

  // 查询入口红点状态（用于顶部「推荐」Tab 新内容提示红点）
  const entryQuery = useQuery({
    queryKey: queryKeys.entry(currentSpaceId),
    queryFn: () => getEntry(),
    staleTime: 60 * 1000,
  });
  const showNewEntryDot = Boolean(entryQuery.data?.show_new_tag);

  const targetAudience = scene === "featured" ? 2 : 1;

  // 拉取当前频道与双频道通用顶层话题标签
  const tagsQuery = useQuery({
    queryKey: queryKeys.tags(targetAudience),
    queryFn: async () => {
      const [sceneTags, universalTags] = await Promise.all([
        getTagNames(targetAudience).catch(() => []),
        getTagNames(3).catch(() => []),
      ]);
      const seen = new Set<StringID>();
      const merged = [];
      for (const item of [...sceneTags, ...universalTags]) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          merged.push(item);
        }
      }
      return merged;
    },
    staleTime: 5 * 60 * 1000,
  });

  // 无限滚动分页拉取 Feed 流（同 session_id 翻页零重复）
  const feedQueryKey = queryKeys.feed(scene, sessionId, currentSpaceId);
  const feedQuery = useInfiniteQuery({
    queryKey: feedQueryKey,
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => {
      const effectiveSessionId =
        pageParam > 0
          ? (serverSessionRef.current.get(sessionId) ?? sessionId)
          : sessionId;
      const res = await getFeed({
        scene,
        session_id: effectiveSessionId,
        page_index: pageParam,
        page_size: PAGE_SIZE,
      });
      if (pageParam === 0 && res.session_id) {
        serverSessionRef.current.set(sessionId, res.session_id);
      }
      return res;
    },
    getNextPageParam: (lastPage, allPages) =>
      lastPage.has_more ? allPages.length : undefined,
    staleTime: 60 * 1000,
  });

  // 合并全部已加载分页并按 post_id 去重（保留后端推荐排序）
  const allCards = useMemo(() => {
    const pages = feedQuery.data?.pages ?? [];
    const seen = new Set<StringID>();
    const merged: FeedCard[] = [];
    for (const page of pages) {
      for (const card of page.list ?? []) {
        const pid = resolveCardPostId(card);
        if (!pid || seen.has(pid)) {
          continue;
        }
        seen.add(pid);
        merged.push(card);
      }
    }
    return merged;
  }, [feedQuery.data]);

  const allPostIds = useMemo(
    () => allCards.map((card) => resolveCardPostId(card)),
    [allCards],
  );

  // 登录态批量补齐评论数摘要（游客态不发请求，避免 401）
  const commentSummaryQuery = useQuery({
    queryKey: queryKeys.commentSummary(scene, allPostIds),
    queryFn: () => fetchCommentSummaryMap(allPostIds, scene),
    enabled: isAuthenticated && allPostIds.length > 0,
    staleTime: 60 * 1000,
    retry: false,
  });

  // 登录态静默检查当日频道浏览时长（门禁默认关闭时不渲染提示条）
  const browseDurationQuery = useQuery({
    queryKey: queryKeys.browseDuration(scene),
    queryFn: () => getBrowseDuration(scene),
    enabled: isAuthenticated,
    staleTime: 2 * 60 * 1000,
    retry: false,
  });

  // 按选中标签与搜索关键词本地实时过滤当前已加载动态
  const filteredCards = useMemo(() => {
    let list = allCards;

    if (selectedFilter) {
      if (selectedFilter.kind === "category") {
        list = list.filter((card) =>
          card.tags?.some((tag) =>
            tag.category_id && tag.category_id !== "0"
              ? tag.category_id === selectedFilter.id
              : tag.id === selectedFilter.id,
          ),
        );
      } else {
        list = list.filter((card) =>
          card.tags?.some((tag) => tag.id === selectedFilter.id),
        );
      }
    }

    const kw = searchKeyword.trim().toLowerCase();
    if (kw) {
      list = list.filter((card) => {
        const author = resolvePostAuthorInfo(card);
        const haystack = [
          card.title,
          card.content,
          card.summary,
          author.displayName,
          author.spaceName,
          ...(card.tags?.map((t) => t.name) ?? []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return haystack.includes(kw);
      });
    }

    return list;
  }, [allCards, searchKeyword, selectedFilter]);

  const selectedTagName = useMemo(() => {
    if (!selectedFilter) {
      return null;
    }
    if (selectedFilter.name) {
      return selectedFilter.name;
    }
    if (selectedFilter.kind === "category") {
      return (
        tagsQuery.data?.find((t) => t.id === selectedFilter.id)?.name ?? null
      );
    }
    for (const card of allCards) {
      const hit = card.tags?.find((t) => t.id === selectedFilter.id);
      if (hit) {
        return hit.name;
      }
    }
    return null;
  }, [allCards, selectedFilter, tagsQuery.data]);

  const hasLocalFilter =
    selectedFilter !== null || searchKeyword.trim().length > 0;

  // 底部哨兵自动触发下一页加载（无本地过滤态自动无限滚动）
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (
      !sentinel ||
      hasLocalFilter ||
      !feedQuery.hasNextPage ||
      feedQuery.isFetchingNextPage ||
      typeof IntersectionObserver === "undefined"
    ) {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          void feedQuery.fetchNextPage();
        }
      },
      { rootMargin: "260px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    feedQuery.fetchNextPage,
    feedQuery.hasNextPage,
    feedQuery.isFetchingNextPage,
    hasLocalFilter,
  ]);

  // 切换「推荐 / 精选」频道
  const handleSwitchChannel = (target: "/" | "/featured") => {
    if (target === "/" && showNewEntryDot && isAuthenticated) {
      void recordEntryClick()
        .then(() => {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.entry(currentSpaceId),
          });
        })
        .catch(() => {});
    }
    navigate(target);
  };

  // 换一批：生成全新 session_id 重新召回推荐流
  const handleRefreshBatch = useCallback(() => {
    const nextSessionId = generateFeedSessionId(
      scene === "featured" ? "feat" : "disc",
    );
    fallbackSessionRef.current.set(scopeKey, nextSessionId);
    setSessionByScope((prev) => ({
      ...prev,
      [scopeKey]: nextSessionId,
    }));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [scene, scopeKey]);

  // 快捷发帖成功后，生成新 session 刷新时间流确保新动态立刻展示
  const handlePostPublished = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["community", "feed"] });
    const nextSessionId = generateFeedSessionId(
      scene === "featured" ? "feat" : "disc",
    );
    fallbackSessionRef.current.set(scopeKey, nextSessionId);
    setSessionByScope((prev) => ({
      ...prev,
      [scopeKey]: nextSessionId,
    }));
  }, [scene, scopeKey]);

  // 右侧轻发现栏切换圈子：更新 X-Space-Id 并刷新时间流
  const handleSelectSpace = useCallback(
    (spaceId: StringID) => {
      if (spaceId === currentSpaceId) {
        return;
      }
      setCurrentSpaceId(spaceId);
      const nextScopeKey = `${scene}:${spaceId}`;
      const nextSessionId = generateFeedSessionId(
        scene === "featured" ? "feat" : "disc",
      );
      fallbackSessionRef.current.set(nextScopeKey, nextSessionId);
      setSessionByScope((prev) => ({
        ...prev,
        [nextScopeKey]: nextSessionId,
      }));
      const targetSpace = spaces.find((s) => s.space_id === spaceId);
      if (targetSpace) {
        toast.success(`已切换至「${targetSpace.name}」`);
      }
    },
    [currentSpaceId, scene, setCurrentSpaceId, spaces],
  );

  // 时间流快捷点赞：乐观更新 + 接口校准 + 点赞埋点
  const likeMutation = useMutation({
    mutationFn: async (vars: {
      postId: StringID;
      action: "like" | "unlike";
    }) => {
      return togglePostLike({
        post_id: vars.postId,
        action: vars.action,
        scene,
      });
    },
    onMutate: async ({ postId, action }) => {
      setLikingIds((prev) => {
        const next = new Set(prev);
        next.add(postId);
        return next;
      });

      await queryClient.cancelQueries({ queryKey: feedQueryKey });
      const previous =
        queryClient.getQueryData<InfiniteData<FeedResponse>>(feedQueryKey);

      queryClient.setQueryData<InfiniteData<FeedResponse>>(
        feedQueryKey,
        (old) => {
          if (!old) {
            return old;
          }
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              list: page.list.map((item) => {
                if (resolveCardPostId(item) !== postId) {
                  return item;
                }
                const nextLiked = action === "like";
                const delta = nextLiked ? 1 : -1;
                return {
                  ...item,
                  is_liked: nextLiked,
                  display_like_count: Math.max(
                    0,
                    (item.display_like_count ?? 0) + delta,
                  ),
                };
              }),
            })),
          };
        },
      );

      return { previous };
    },
    onSuccess: (res, { postId, action }) => {
      trackPostLike(postId, action, scene);
      queryClient.setQueryData<InfiniteData<FeedResponse>>(
        feedQueryKey,
        (old) => {
          if (!old) {
            return old;
          }
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              list: page.list.map((item) => {
                if (resolveCardPostId(item) !== postId) {
                  return item;
                }
                return {
                  ...item,
                  is_liked: res.is_liked,
                  display_like_count: parseServerLikeCount(
                    res.display_like_count,
                    item.display_like_count,
                  ),
                };
              }),
            })),
          };
        },
      );
    },
    onError: (err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(feedQueryKey, context.previous);
      }
      toast.error(
        err instanceof ApiError ? err.message : "操作失败，请稍后重试",
      );
    },
    onSettled: (_data, _err, { postId }) => {
      setLikingIds((prev) => {
        const next = new Set(prev);
        next.delete(postId);
        return next;
      });
    },
  });

  // 作者本人在时间流菜单删除动态
  const deleteMutation = useMutation({
    mutationFn: (postId: StringID) => deletePost(postId),
    onSuccess: (_data, postId) => {
      setDeleteTargetCard(null);
      queryClient.setQueryData<InfiniteData<FeedResponse>>(
        feedQueryKey,
        (old) => {
          if (!old) {
            return old;
          }
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              list: page.list.filter(
                (item) => resolveCardPostId(item) !== postId,
              ),
            })),
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: ["community", "feed"] });
      toast.success("动态已删除");
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "删除失败，请稍后重试",
      );
    },
  });

  const handleToggleLike = useCallback(
    (card: FeedCard) => {
      if (!requireAuth("登录后即可为动态点赞")) {
        return;
      }
      const postId = resolveCardPostId(card);
      if (likingIds.has(postId)) {
        return;
      }
      const action: "like" | "unlike" = card.is_liked ? "unlike" : "like";
      likeMutation.mutate({ postId, action });
    },
    [likeMutation, likingIds, requireAuth],
  );

  const handleOpenPost = useCallback(
    (postId: StringID) => {
      navigate(`/posts/${encodeURIComponent(postId)}?scene=${scene}`, {
        state: { fromScene: scene },
      });
    },
    [navigate, scene],
  );

  const handleSelectTopCategory = useCallback(
    (tagId: StringID, tagName: string) => {
      setSelectedFilter((prev) =>
        prev?.kind === "category" && prev.id === tagId
          ? null
          : { kind: "category", id: tagId, name: tagName },
      );
    },
    [],
  );

  const handleSelectCardTag = useCallback(
    (tagId: StringID, tagName?: string) => {
      setSelectedFilter((prev) =>
        prev?.kind === "tag" && prev.id === tagId
          ? null
          : { kind: "tag", id: tagId, name: tagName },
      );
    },
    [],
  );

  const topTags = tagsQuery.data ?? [];
  const effectiveSessionId =
    serverSessionRef.current.get(sessionId) ?? sessionId;

  return (
    <div className="flex min-h-screen w-full items-start">
      {/* 居中 640px 单列主时间流 */}
      <div className="min-h-screen w-full min-w-0 bg-white lg:max-w-[640px] lg:border-x lg:border-[#EFF1F3]">
        {/* 吸顶清爽顶条：推荐 / 精选 + 换一批 + 话题 Chips */}
        <div className="sticky top-[52px] z-20 border-b border-[#EFF1F3] bg-white/92 backdrop-blur-md lg:top-0">
          {/* 顶部频道切换与刷新图标 */}
          <div className="flex h-[52px] items-center justify-between px-5">
            <div className="flex h-full items-center gap-7" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={scene === "discover"}
                onClick={() => handleSwitchChannel("/")}
                className={cn(
                  "relative flex h-full items-center text-[15.5px] transition-colors",
                  scene === "discover"
                    ? "font-bold text-[#0F1419]"
                    : "font-medium text-[#536471] hover:text-[#0F1419]",
                )}
              >
                <span className="relative">
                  推荐
                  {showNewEntryDot && (
                    <span
                      className="absolute -right-2.5 top-0.5 h-1.5 w-1.5 rounded-full bg-[#F43F5E]"
                      title="有新动态"
                    />
                  )}
                </span>
                {scene === "discover" && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full bg-[#2563EB]" />
                )}
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={scene === "featured"}
                onClick={() => handleSwitchChannel("/featured")}
                className={cn(
                  "relative flex h-full items-center text-[15.5px] transition-colors",
                  scene === "featured"
                    ? "font-bold text-[#0F1419]"
                    : "font-medium text-[#536471] hover:text-[#0F1419]",
                )}
              >
                <span>精选</span>
                {scene === "featured" && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-full bg-[#2563EB]" />
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={handleRefreshBatch}
              disabled={feedQuery.isFetching && !feedQuery.isFetchingNextPage}
              title="换一批推荐"
              aria-label="换一批推荐"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419] disabled:opacity-50"
            >
              <RefreshCw
                className={cn(
                  "h-[17px] w-[17px]",
                  feedQuery.isFetching &&
                    !feedQuery.isFetchingNextPage &&
                    "animate-spin text-[#2563EB]",
                )}
              />
            </button>
          </div>

          {/* 单行轻盈话题 Chips */}
          <div
            role="tablist"
            aria-label="话题筛选"
            className="no-scrollbar flex items-center gap-2 overflow-x-auto px-5 pb-3 pt-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedFilter === null}
              onClick={() => setSelectedFilter(null)}
              className={cn(
                "shrink-0 rounded-full px-3.5 py-1 text-[13px] font-medium transition-colors",
                selectedFilter === null
                  ? "bg-[#0F1419] text-white"
                  : "border border-[#EFF1F3] bg-white text-[#536471] hover:bg-[#F7F8FA] hover:text-[#0F1419]",
              )}
            >
              全部
            </button>

            {tagsQuery.isLoading ? (
              <>
                <Skeleton className="h-7 w-16 shrink-0 rounded-full bg-[#F2F4F7]" />
                <Skeleton className="h-7 w-20 shrink-0 rounded-full bg-[#F2F4F7]" />
                <Skeleton className="h-7 w-16 shrink-0 rounded-full bg-[#F2F4F7]" />
              </>
            ) : (
              topTags.map((tag) => {
                const active =
                  selectedFilter?.kind === "category" &&
                  selectedFilter.id === tag.id;
                return (
                  <button
                    key={tag.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => handleSelectTopCategory(tag.id, tag.name)}
                    className={cn(
                      "shrink-0 rounded-full px-3 py-1 text-[13px] font-medium transition-colors",
                      active
                        ? "bg-[#0F1419] text-white"
                        : "border border-[#EFF1F3] bg-white text-[#536471] hover:bg-[#F7F8FA] hover:text-[#0F1419]",
                    )}
                  >
                    #{tag.name}
                  </button>
                );
              })
            )}

            {/* 若点击了动态正文中的细分话题，额外显示可一键清除的激活 Chip */}
            {selectedFilter?.kind === "tag" && selectedTagName && (
              <button
                type="button"
                onClick={() => setSelectedFilter(null)}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#EFF6FF] px-3 py-1 text-[13px] font-medium text-[#2563EB]"
              >
                <span>#{selectedTagName}</span>
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        {/* 时间流顶部内置「微博式快捷发帖框」 */}
        <QuickComposer
          scene={scene}
          tags={topTags}
          onPublished={handlePostPublished}
        />

        {/* 搜索关键词激活提示条 */}
        {searchKeyword.trim() && (
          <div className="flex items-center justify-between border-b border-[#EFF1F3] bg-[#F7F8FA] px-5 py-2.5 text-xs text-[#536471]">
            <span className="flex items-center gap-1.5 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#8B98A5]" />
              <span className="truncate">
                搜索「<strong className="text-[#0F1419]">{searchKeyword.trim()}</strong>」匹配{" "}
                {filteredCards.length} 条已加载动态
              </span>
            </span>
            <button
              type="button"
              onClick={() => setSearchKeyword("")}
              className="shrink-0 font-medium text-[#2563EB] hover:underline"
            >
              清除
            </button>
          </div>
        )}

        {/* 单列时间流主体：骨架屏 / 错误态 / 空态 / 动态条目流 */}
        {feedQuery.isLoading ? (
          <FeedSkeleton count={4} />
        ) : feedQuery.isError ? (
          <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#FFF1F2] text-[#F43F5E]">
              <AlertCircle className="h-5 w-5" />
            </div>
            <h3 className="mt-3.5 text-[15px] font-semibold text-[#0F1419]">
              时间流暂时无法加载
            </h3>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#536471]">
              {feedQuery.error instanceof ApiError
                ? feedQuery.error.message
                : "网络连接出现波动，请重试。"}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void feedQuery.refetch()}
              className="mt-4 gap-1.5 rounded-full border-[#EFF1F3]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              重新加载
            </Button>
          </div>
        ) : allCards.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#F7F8FA] text-[#536471]">
              <Compass className="h-5 w-5" />
            </div>
            <h3 className="mt-3.5 text-[15px] font-semibold text-[#0F1419]">
              {scene === "featured"
                ? "精选频道暂无新动态"
                : "当前圈子暂时还没有动态"}
            </h3>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#8B98A5]">
              可以在上方直接发一条新鲜事，或点击右上角刷新试试。
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefreshBatch}
              className="mt-4 gap-1.5 rounded-full border-[#EFF1F3]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              换一批试试
            </Button>
          </div>
        ) : filteredCards.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F7F8FA] text-[#8B98A5]">
              {searchKeyword.trim() ? (
                <Search className="h-4 w-4" />
              ) : (
                <Tag className="h-4 w-4" />
              )}
            </div>
            <h3 className="mt-3 text-[14.5px] font-semibold text-[#0F1419]">
              {searchKeyword.trim()
                ? `未找到包含「${searchKeyword.trim()}」的已加载动态`
                : `当前已加载动态中暂无「#${selectedTagName ?? "该话题"}」`}
            </h3>
            <p className="mt-1 max-w-sm text-xs text-[#8B98A5]">
              可以清除筛选条件查看全部内容，或继续加载更多动态。
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedFilter(null);
                  setSearchKeyword("");
                }}
                className="rounded-full border-[#EFF1F3]"
              >
                查看全部动态
              </Button>
              {feedQuery.hasNextPage && (
                <Button
                  size="sm"
                  disabled={feedQuery.isFetchingNextPage}
                  onClick={() => void feedQuery.fetchNextPage()}
                  className="rounded-full bg-[#0F1419] text-white hover:bg-[#272C30]"
                >
                  {feedQuery.isFetchingNextPage && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  加载更多
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div>
              {filteredCards.map((card) => {
                const postId = resolveCardPostId(card);
                return (
                  <FeedCardItem
                    key={postId}
                    card={card}
                    scene={scene}
                    sessionId={effectiveSessionId}
                    commentCount={commentSummaryQuery.data?.[postId]}
                    isLiking={likingIds.has(postId)}
                    onOpenPost={handleOpenPost}
                    onToggleLike={handleToggleLike}
                    onSelectTag={handleSelectCardTag}
                    onRequestDelete={setDeleteTargetCard}
                  />
                );
              })}
            </div>

            {/* 无限滚动哨兵与底部状态提示 */}
            <div
              ref={loadMoreSentinelRef}
              className="flex flex-col items-center justify-center py-6"
            >
              {feedQuery.isFetchingNextPage ? (
                <div className="inline-flex items-center gap-2 text-xs text-[#8B98A5]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#2563EB]" />
                  <span>正在加载更多动态...</span>
                </div>
              ) : feedQuery.hasNextPage ? (
                <button
                  type="button"
                  onClick={() => void feedQuery.fetchNextPage()}
                  className="rounded-full border border-[#EFF1F3] bg-white px-5 py-1.5 text-xs font-medium text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
                >
                  {hasLocalFilter ? "加载更多动态以继续筛选" : "加载更多"}
                </button>
              ) : (
                <p className="text-xs text-[#8B98A5]">
                  已经到底了 · 点击右上角刷新换一批
                </p>
              )}
            </div>
          </>
        )}
      </div>

      {/* 右侧 290px 轻发现栏 */}
      <FeedRightRail
        searchKeyword={searchKeyword}
        onSearchChange={setSearchKeyword}
        onSelectSpace={handleSelectSpace}
        browseDuration={browseDurationQuery.data}
      />

      {/* 作者删除动态二次确认弹窗 */}
      <Dialog
        open={Boolean(deleteTargetCard)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTargetCard(null);
          }
        }}
      >
        <DialogContent className="max-w-sm rounded-2xl border-[#EFF1F3]">
          <DialogHeader>
            <DialogTitle className="text-[#0F1419]">
              确认删除这条动态？
            </DialogTitle>
            <DialogDescription className="text-[#536471]">
              删除后该动态将立即下架且无法恢复。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() => setDeleteTargetCard(null)}
              className="rounded-full border-[#EFF1F3]"
            >
              取消
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() => {
                if (deleteTargetCard) {
                  deleteMutation.mutate(resolveCardPostId(deleteTargetCard));
                }
              }}
              className="rounded-full bg-[#F43F5E] hover:bg-[#E11D48]"
            >
              {deleteMutation.isPending && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              确认删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default FeedPage;
