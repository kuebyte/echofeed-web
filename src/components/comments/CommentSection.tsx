import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ChevronDown,
  Loader2,
  Lock,
  MessageCircle,
  MessageSquareOff,
  RefreshCw,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import type {
  CommentLocateResult,
  CommentPage,
  CommentView,
  CommunityScene,
  StringID,
} from "@/types";
import { ApiError, createComment, getComments, locateComment } from "@/api";
import { queryClient, queryKeys } from "@/lib/queryClient";
import { cn, getAvatarFallback, isValidStringID } from "@/lib/utils";
import { useAuthStore } from "@/stores";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Label,
  Skeleton,
  Switch,
  Textarea,
} from "@/components/ui";
import { CommentItem } from "./CommentItem";

export interface CommentSectionProps {
  postId: StringID;
  scene: CommunityScene;
  /** 帖子作者 user_id（用于楼层“作者”标识） */
  postAuthorUserId?: StringID | null;
  /** 帖子维度评论开关（false 时提示关闭） */
  postCommentsEnabled?: boolean;
  /** 来自 URL ?commentId=... 的互动消息定位目标 */
  locateCommentId?: StringID | null;
  /** 将最新公开评论总数同步给详情页互动栏 */
  onTotalCountChange?: (count: number) => void;
  /** 供详情页点击互动栏评论按钮时聚焦输入框 */
  composerRef?: React.RefObject<HTMLTextAreaElement | null>;
}

type CommentSortMode = "hot" | "latest";

/** 解析评论分页游标（兼容 discover hasAfter/afterCursor 与 featured hasMore/nextCursor） */
function getNextCommentCursor(page: CommentPage): string | undefined {
  const hasMore = Boolean(page.hasAfter ?? page.hasMore);
  const cursor = page.afterCursor ?? page.nextCursor;
  if (!hasMore || !cursor) {
    return undefined;
  }
  return cursor;
}

/** 从 locateComment 响应中解析定位的一级评论与楼中楼回复 */
function extractLocatedComments(result?: CommentLocateResult): {
  locatedRoots: CommentView[];
  locatedRepliesByRoot: Record<StringID, CommentView[]>;
  targetUnavailable: boolean;
} {
  if (!result) {
    return {
      locatedRoots: [],
      locatedRepliesByRoot: {},
      targetUnavailable: false,
    };
  }

  const locatedRoots: CommentView[] = [];
  const locatedRepliesByRoot: Record<StringID, CommentView[]> = {};

  if (Array.isArray(result.segments) && result.segments.length > 0) {
    for (const seg of result.segments) {
      if (!seg.parentId || seg.parentId === "0") {
        locatedRoots.push(...(seg.items ?? []));
      } else {
        locatedRepliesByRoot[seg.parentId] = [
          ...(locatedRepliesByRoot[seg.parentId] ?? []),
          ...(seg.items ?? []),
        ];
      }
    }
  } else {
    const flat = [
      ...(result.before ?? []),
      ...(result.target ? [result.target] : []),
      ...(result.after ?? []),
    ];
    for (const item of flat) {
      if (!item.parentId || item.parentId === "0" || item.level <= 1) {
        locatedRoots.push(item);
      } else {
        const rootKey =
          item.rootId && item.rootId !== "0" ? item.rootId : item.parentId;
        locatedRepliesByRoot[rootKey] = [
          ...(locatedRepliesByRoot[rootKey] ?? []),
          item,
        ];
      }
    }
  }

  const normalStatuses = new Set([
    "visible",
    "ok",
    "published",
    "available",
    "normal",
    "active",
  ]);
  const statusLower = (result.targetStatus ?? "").toLowerCase();
  const targetUnavailable =
    Boolean(statusLower) &&
    !normalStatuses.has(statusLower) &&
    locatedRoots.length === 0 &&
    Object.keys(locatedRepliesByRoot).length === 0;

  return { locatedRoots, locatedRepliesByRoot, targetUnavailable };
}

/**
 * V2 单栏动态详情正下方评论流：
 * - 全宽评论输入框（头像 + 圆角输入区 + 匿名评论开关 + 蓝色发布按钮）
 * - 宽敞自然的单列楼中楼评论列表（支持消息定位、按热度/按最新排序与分页加载）
 */
export function CommentSection({
  postId,
  scene,
  postAuthorUserId,
  postCommentsEnabled = true,
  locateCommentId,
  onTotalCountChange,
  composerRef,
}: CommentSectionProps) {
  const { user, isAuthenticated, openAuthModal, requireAuth } = useAuthStore();

  const [sortMode, setSortMode] = useState<CommentSortMode>("hot");
  const [content, setContent] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const scrolledLocateIdRef = useRef<string | null>(null);
  const validLocateId =
    locateCommentId && isValidStringID(locateCommentId)
      ? locateCommentId
      : null;

  // 分页拉取一级评论列表（登录态请求，游客展示友好登录引导）
  const commentsQueryKey = queryKeys.comments(scene, postId);
  const commentsQuery = useInfiniteQuery({
    queryKey: commentsQueryKey,
    initialPageParam: {
      cursor: undefined as string | undefined,
      rankingContext: undefined as string | undefined,
    },
    queryFn: ({ pageParam }) =>
      getComments({
        scene,
        postId,
        cursor: pageParam.cursor,
        rankingContext: pageParam.rankingContext,
      }),
    getNextPageParam: (lastPage) => {
      const nextCursor = getNextCommentCursor(lastPage);
      if (!nextCursor) {
        return undefined;
      }
      return {
        cursor: nextCursor,
        rankingContext: lastPage.rankingContext || undefined,
      };
    },
    enabled: isAuthenticated && isValidStringID(postId),
    staleTime: 30 * 1000,
    retry: (failureCount, err) => {
      if (err instanceof ApiError && (err.isUnauthorized || err.status === 403)) {
        return false;
      }
      return failureCount < 1;
    },
  });

  // 携带 ?commentId= 时调用 locateComment 精准定位目标楼层
  const locateQuery = useQuery({
    queryKey: queryKeys.commentLocate(scene, postId, validLocateId ?? ""),
    queryFn: () =>
      locateComment({
        scene,
        postId,
        commentId: validLocateId!,
      }),
    enabled:
      isAuthenticated && isValidStringID(postId) && Boolean(validLocateId),
    staleTime: 60 * 1000,
    retry: false,
  });

  const located = useMemo(
    () => extractLocatedComments(locateQuery.data),
    [locateQuery.data],
  );

  const firstPageSummary = commentsQuery.data?.pages?.[0]?.summary;
  const isGateClosed =
    commentsQuery.error instanceof ApiError &&
    commentsQuery.error.reason === "comments_disabled";
  const commentsDisabled =
    !postCommentsEnabled ||
    isGateClosed ||
    firstPageSummary?.commentsEnabled === false;
  const submitDisabled =
    commentsDisabled || firstPageSummary?.submitEnabled === false;

  // 合并消息定位评论与常规分页列表（去重并保留子回复预览）
  const displayedComments = useMemo(() => {
    const map = new Map<StringID, CommentView>();

    for (const item of located.locatedRoots) {
      map.set(item.id, item);
    }
    for (const page of commentsQuery.data?.pages ?? []) {
      for (const item of page.items ?? []) {
        const existing = map.get(item.id);
        if (!existing) {
          map.set(item.id, item);
        } else if (!existing.repliesPreview && item.repliesPreview) {
          map.set(item.id, { ...existing, repliesPreview: item.repliesPreview });
        }
      }
    }

    const list = Array.from(map.values());
    if (sortMode === "latest") {
      return [...list].sort((a, b) => {
        const aLocated =
          a.id === validLocateId || Boolean(located.locatedRepliesByRoot[a.id]);
        const bLocated =
          b.id === validLocateId || Boolean(located.locatedRepliesByRoot[b.id]);
        if (aLocated !== bLocated) {
          return aLocated ? -1 : 1;
        }
        return (b.publishedAt || b.createdAt) - (a.publishedAt || a.createdAt);
      });
    }
    return list;
  }, [
    commentsQuery.data,
    located.locatedRepliesByRoot,
    located.locatedRoots,
    sortMode,
    validLocateId,
  ]);

  const totalCommentCount =
    firstPageSummary?.publicCommentCount ??
    firstPageSummary?.publicCount ??
    displayedComments.length;

  useEffect(() => {
    if (isAuthenticated && commentsQuery.isSuccess) {
      onTotalCountChange?.(totalCommentCount);
    }
  }, [
    commentsQuery.isSuccess,
    isAuthenticated,
    onTotalCountChange,
    totalCommentCount,
  ]);

  // 定位评论渲染后自动滚动至视口中央
  useEffect(() => {
    if (!validLocateId || scrolledLocateIdRef.current === validLocateId) {
      return;
    }
    if (!commentsQuery.isSuccess && !locateQuery.isSuccess) {
      return;
    }
    const timer = window.setTimeout(() => {
      const escapedId =
        typeof CSS !== "undefined" && typeof CSS.escape === "function"
          ? CSS.escape(validLocateId)
          : validLocateId;
      const targetEl = document.querySelector<HTMLElement>(
        `[data-comment-id="${escapedId}"]`,
      );
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
        scrolledLocateIdRef.current = validLocateId;
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [
    commentsQuery.isSuccess,
    displayedComments.length,
    locateQuery.isSuccess,
    validLocateId,
  ]);

  const handleRefresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: commentsQueryKey });
    if (validLocateId) {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.commentLocate(scene, postId, validLocateId),
      });
    }
  }, [commentsQueryKey, postId, scene, validLocateId]);

  const handleSubmitComment = async () => {
    if (!requireAuth("登录后即可发表评论与参与讨论")) {
      return;
    }
    if (submitDisabled) {
      toast.info("当前评论功能已关闭");
      return;
    }
    const trimmed = content.trim();
    if (!trimmed) {
      toast.error("请先输入评论内容");
      return;
    }

    setSubmitting(true);
    try {
      await createComment({
        scene,
        postId,
        content: trimmed,
        isAnonymous,
      });
      setContent("");
      toast.success("评论已发布");
      handleRefresh();
      void queryClient.invalidateQueries({
        queryKey: ["community", "comment-summary"],
      });
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "评论发布失败，请稍后重试",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const currentUserName = user?.nickname || user?.username || "";

  return (
    <section id="post-comments" aria-label="评论区" className="bg-white">
      {/* 全宽评论输入框（头像 + 输入框 + 匿名开关 + 蓝色发布按钮） */}
      <div className="border-b border-[#EFF1F3] px-5 py-4">
        {commentsDisabled ? (
          <div className="flex items-center gap-2.5 rounded-xl bg-[#F7F8FA] px-4 py-3 text-xs text-[#536471]">
            <MessageSquareOff className="h-4 w-4 shrink-0 text-[#8B98A5]" />
            <span>
              {isGateClosed
                ? "当前频道评论功能暂未开放。"
                : "作者已关闭本条动态的评论功能。"}
            </span>
          </div>
        ) : (
          <div className="flex items-start gap-3">
            {isAuthenticated && user ? (
              <Avatar className="mt-0.5 h-9 w-9 shrink-0 border border-[#EFF1F3]">
                {user.avatar_url ? (
                  <AvatarImage src={user.avatar_url} alt={currentUserName} />
                ) : null}
                <AvatarFallback className="bg-[#F2F4F7] text-xs font-semibold text-[#0F1419]">
                  {getAvatarFallback(currentUserName)}
                </AvatarFallback>
              </Avatar>
            ) : (
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F2F4F7] text-[#8B98A5]">
                <UserRound className="h-4 w-4" />
              </span>
            )}

            <div className="min-w-0 flex-1">
              <Textarea
                ref={composerRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    (e.metaKey || e.ctrlKey) &&
                    e.key === "Enter" &&
                    content.trim() &&
                    !submitting
                  ) {
                    e.preventDefault();
                    void handleSubmitComment();
                  }
                }}
                placeholder="写下你的评论..."
                maxLength={800}
                rows={2}
                disabled={submitDisabled}
                className="min-h-[72px] resize-none rounded-xl border-[#EFF1F3] bg-[#F7F8FA]/60 text-[14.5px] leading-relaxed text-[#0F1419] placeholder:text-[#8B98A5] focus-visible:border-[#2563EB]/40 focus-visible:bg-white focus-visible:ring-0"
              />

              <div className="mt-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Switch
                    id="comment-anonymous-switch"
                    checked={isAnonymous}
                    onCheckedChange={setIsAnonymous}
                    disabled={submitDisabled}
                  />
                  <Label
                    htmlFor="comment-anonymous-switch"
                    className="cursor-pointer text-xs font-normal text-[#536471]"
                  >
                    匿名评论
                  </Label>
                </div>

                <div className="flex items-center gap-2.5">
                  {content.length > 0 && (
                    <span className="text-[11.5px] text-[#8B98A5] tabular-nums">
                      {content.length}/800
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={
                      submitting ||
                      submitDisabled ||
                      (isAuthenticated && !content.trim())
                    }
                    onClick={() => void handleSubmitComment()}
                    className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {submitting && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    <span>发布</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 评论流顶栏：全部评论计数 + 排序切换 + 刷新 */}
      {isAuthenticated && (
        <div className="flex items-center justify-between border-b border-[#EFF1F3] px-5 py-3">
          <h2 className="text-[14px] font-bold text-[#0F1419] tabular-nums">
            全部评论
            {commentsQuery.isSuccess ? ` (${totalCommentCount})` : ""}
          </h2>

          <div className="flex items-center gap-1.5">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
                >
                  <span>{sortMode === "hot" ? "按热度" : "按最新"}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#8B98A5]" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-28 rounded-xl border-[#EFF1F3]"
              >
                <DropdownMenuItem
                  onClick={() => setSortMode("hot")}
                  className={cn(
                    sortMode === "hot" && "font-semibold text-[#2563EB]",
                  )}
                >
                  按热度
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => setSortMode("latest")}
                  className={cn(
                    sortMode === "latest" && "font-semibold text-[#2563EB]",
                  )}
                >
                  按最新
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={commentsQuery.isFetching}
              aria-label="刷新评论"
              title="刷新评论"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[#8B98A5] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419] disabled:opacity-50"
            >
              <RefreshCw
                className={cn(
                  "h-3.5 w-3.5",
                  commentsQuery.isFetching && "animate-spin text-[#2563EB]",
                )}
              />
            </button>
          </div>
        </div>
      )}

      {/* 评论主体列表 */}
      {!isAuthenticated ? (
        <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#F7F8FA] text-[#536471]">
            <Lock className="h-5 w-5" />
          </div>
          <h3 className="mt-3 text-[15px] font-semibold text-[#0F1419]">
            登录后查看完整评论与楼中楼
          </h3>
          <p className="mt-1 max-w-xs text-xs leading-relaxed text-[#8B98A5]">
            支持实名或匿名发表评论、参与回复互动与接收消息提醒。
          </p>
          <button
            type="button"
            onClick={() =>
              openAuthModal({
                tab: "login",
                reason: "登录后即可查看全部评论并参与讨论",
              })
            }
            className="mt-4 inline-flex h-9 items-center rounded-full bg-[#0F1419] px-5 text-xs font-semibold text-white transition-colors hover:bg-[#272C30]"
          >
            登录 / 注册
          </button>
        </div>
      ) : commentsQuery.isLoading ? (
        <div className="divide-y divide-[#EFF1F3]">
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="flex gap-3 px-5 py-4">
              <Skeleton className="h-9 w-9 shrink-0 rounded-full bg-[#F2F4F7]" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-28 bg-[#F2F4F7]" />
                <Skeleton className="h-3.5 w-full bg-[#F7F8FA]" />
                <Skeleton className="h-3.5 w-3/4 bg-[#F7F8FA]" />
              </div>
            </div>
          ))}
        </div>
      ) : commentsQuery.isError && !isGateClosed ? (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
          <AlertCircle className="h-6 w-6 text-[#F43F5E]" />
          <p className="mt-2 text-xs text-[#536471]">
            {commentsQuery.error instanceof ApiError
              ? commentsQuery.error.message
              : "评论列表加载失败，请重试"}
          </p>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void commentsQuery.refetch()}
            className="mt-3 rounded-full border-[#EFF1F3] text-xs"
          >
            重新加载
          </Button>
        </div>
      ) : (
        <>
          {validLocateId && located.targetUnavailable && (
            <div className="mx-5 mt-3 rounded-xl bg-[#FFFBEB] px-3.5 py-2.5 text-xs text-amber-800">
              该互动消息指向的原评论已删除或暂不可见。
            </div>
          )}

          {displayedComments.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F7F8FA] text-[#8B98A5]">
                <MessageCircle className="h-5 w-5" />
              </div>
              <p className="mt-3 text-[14px] font-medium text-[#0F1419]">
                还没有评论
              </p>
              <p className="mt-1 text-xs text-[#8B98A5]">
                {commentsDisabled
                  ? "当前暂无公开评论"
                  : "抢占沙发，分享你的第一条想法吧"}
              </p>
            </div>
          ) : (
            <div>
              {displayedComments.map((comment) => (
                <CommentItem
                  key={comment.id}
                  comment={comment}
                  postId={postId}
                  scene={scene}
                  postAuthorUserId={postAuthorUserId}
                  commentsDisabled={commentsDisabled}
                  locateCommentId={validLocateId}
                  locatedReplies={located.locatedRepliesByRoot[comment.id]}
                  onAfterMutation={handleRefresh}
                />
              ))}

              {commentsQuery.hasNextPage && (
                <div className="flex justify-center py-5">
                  <button
                    type="button"
                    disabled={commentsQuery.isFetchingNextPage}
                    onClick={() => void commentsQuery.fetchNextPage()}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#EFF1F3] bg-white px-5 py-1.5 text-xs font-medium text-[#2563EB] transition-colors hover:bg-[#EFF6FF]"
                  >
                    {commentsQuery.isFetchingNextPage ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>加载中...</span>
                      </>
                    ) : (
                      <span>加载更多评论</span>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
