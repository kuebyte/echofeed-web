import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Heart,
  Loader2,
  MessageCircle,
  Send,
  Trash2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import type {
  CommentPage,
  CommentView,
  CommunityScene,
  StringID,
} from "@/types";
import {
  ApiError,
  createComment,
  deleteComment,
  getCommentReplies,
  likeComment,
} from "@/api";
import {
  cn,
  formatCompactCount,
  formatRelativeTime,
  getAvatarFallback,
} from "@/lib/utils";
import { useAuthStore } from "@/stores";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Switch,
  Textarea,
} from "@/components/ui";

export interface CommentItemProps {
  comment: CommentView;
  postId: StringID;
  scene: CommunityScene;
  /** 帖子作者 user_id（可选，用于标注“作者”轻徽章） */
  postAuthorUserId?: StringID | null;
  commentsDisabled?: boolean;
  /** 若由互动消息跳转，传入目标定位评论 ID */
  locateCommentId?: StringID | null;
  /** 若目标评论在当前一级评论的楼中楼内，传入定位返回的子回复切片 */
  locatedReplies?: CommentView[];
  /** 评论发布/删除/点赞后通知父级刷新汇总缓存 */
  onAfterMutation: () => void;
}

interface ReplyTargetState {
  parentId: StringID;
  targetName: string;
}

/** 格式化评论作者展示名（兼容匿名编号展示，如“匿名用户 #04”） */
function resolveCommentAuthorName(comment: CommentView): string {
  const base = comment.author?.displayName?.trim();
  if (comment.isAnonymous) {
    if (base) {
      return base;
    }
    return comment.anonymousNo ? `匿名用户 #${comment.anonymousNo}` : "匿名用户";
  }
  return base || "社区成员";
}

/** 提取分页下一页游标与是否有更多（兼容 discover 与 featured 字段差异） */
function extractReplyPagination(page?: CommentPage): {
  hasMore: boolean;
  nextCursor: string | null;
  rankingContext: string;
} {
  if (!page) {
    return { hasMore: false, nextCursor: null, rankingContext: "" };
  }
  const hasMore = Boolean(page.hasAfter ?? page.hasMore);
  const nextCursor = page.afterCursor ?? page.nextCursor ?? null;
  return {
    hasMore,
    nextCursor,
    rankingContext: page.rankingContext ?? "",
  };
}

/** 判断评论发言人是否为本帖作者（仅基于真实 userId 比对，不臆测） */
function isPostAuthorComment(
  comment: CommentView,
  postAuthorUserId?: StringID | null,
): boolean {
  if (comment.isAnonymous || !postAuthorUserId) {
    return false;
  }
  return Boolean(
    comment.author?.userId && comment.author.userId === postAuthorUserId,
  );
}

/** 单条评论头像组件（匿名态展示轮廓图标，实名态展示头像或首字母） */
function CommentAvatar({
  comment,
  size = "md",
}: {
  comment: CommentView;
  size?: "sm" | "md";
}) {
  const authorName = resolveCommentAuthorName(comment);
  const avatarSrc =
    comment.author?.avatar?.trim() || comment.author?.avatarUrl?.trim() || "";
  const sizeClass = size === "sm" ? "h-6 w-6" : "h-9 w-9";

  if (comment.isAnonymous) {
    return (
      <span
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full bg-[#F2F4F7] text-[#8B98A5]",
          sizeClass,
        )}
        aria-label="匿名评论用户"
      >
        <UserRound className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} />
      </span>
    );
  }

  return (
    <Avatar className={cn("shrink-0 border border-[#EFF1F3]", sizeClass)}>
      {avatarSrc ? <AvatarImage src={avatarSrc} alt={authorName} /> : null}
      <AvatarFallback className="bg-[#F2F4F7] text-xs font-semibold text-[#0F1419]">
        {getAvatarFallback(authorName)}
      </AvatarFallback>
    </Avatar>
  );
}

/**
 * V2 单列自然楼中楼评论项：
 * - 纯白底 + 1px #EFF1F3 极细分割线
 * - 命中 ?commentId= 时整块浅蓝高亮并显示「消息定位」标签
 * - 内嵌软灰 #F7F8FA 无重边框回复区，支持按需分页展开、点赞、内联回复与本人删评
 */
export function CommentItem({
  comment,
  postId,
  scene,
  postAuthorUserId,
  commentsDisabled = false,
  locateCommentId,
  locatedReplies,
  onAfterMutation,
}: CommentItemProps) {
  const { requireAuth } = useAuthStore();

  // 一级评论本地乐观点赞态
  const [rootLiked, setRootLiked] = useState(comment.likedByMe);
  const [rootLikeCount, setRootLikeCount] = useState(comment.likeCount);
  const [rootLiking, setRootLiking] = useState(false);

  useEffect(() => {
    setRootLiked(comment.likedByMe);
    setRootLikeCount(comment.likeCount);
  }, [comment.id, comment.likeCount, comment.likedByMe]);

  // 楼中楼二级回复分页状态
  const previewMeta = extractReplyPagination(comment.repliesPreview);
  const [extraReplies, setExtraReplies] = useState<CommentView[]>([]);
  const [replyCursor, setReplyCursor] = useState<string | null>(
    previewMeta.nextCursor,
  );
  const [replyRankingCtx, setReplyRankingCtx] = useState<string>(
    previewMeta.rankingContext,
  );
  const [hasMoreReplies, setHasMoreReplies] = useState<boolean>(
    previewMeta.hasMore,
  );
  const [loadedExtraOnce, setLoadedExtraOnce] = useState(false);
  const [loadingReplies, setLoadingReplies] = useState(false);
  const [collapsedExtra, setCollapsedExtra] = useState(false);

  // 二级回复局部点赞与删评状态
  const [replyLikeOverrides, setReplyLikeOverrides] = useState<
    Record<StringID, { likedByMe: boolean; likeCount: number }>
  >({});
  const [replyLikingIds, setReplyLikingIds] = useState<Set<StringID>>(
    () => new Set(),
  );
  const [deletedReplyIds, setDeletedReplyIds] = useState<Set<StringID>>(
    () => new Set(),
  );

  // 内联回复表单状态
  const [replyTarget, setReplyTarget] = useState<ReplyTargetState | null>(null);
  const [replyContent, setReplyContent] = useState("");
  const [replyAnonymous, setReplyAnonymous] = useState(false);
  const [submittingReply, setSubmittingReply] = useState(false);

  // 删除确认弹窗状态
  const [deleteTargetId, setDeleteTargetId] = useState<StringID | null>(null);
  const [deleting, setDeleting] = useState(false);

  // 合并预览回复 + 定位回复 + 按需加载回复（按 id 去重）
  const mergedReplies = useMemo(() => {
    const map = new Map<StringID, CommentView>();
    const addList = (items?: CommentView[]) => {
      if (!items) {
        return;
      }
      for (const item of items) {
        if (!deletedReplyIds.has(item.id)) {
          map.set(item.id, item);
        }
      }
    };
    addList(comment.repliesPreview?.items);
    addList(locatedReplies);
    if (!collapsedExtra) {
      addList(extraReplies);
    }
    return Array.from(map.values());
  }, [
    collapsedExtra,
    comment.repliesPreview?.items,
    deletedReplyIds,
    extraReplies,
    locatedReplies,
  ]);

  const isRootLocated = locateCommentId === comment.id;
  const hasLocatedChild = Boolean(
    locateCommentId &&
      !isRootLocated &&
      mergedReplies.some((r) => r.id === locateCommentId),
  );

  const totalKnownReplyCount = Math.max(
    comment.replyCount ?? 0,
    comment.directReplyCount ?? 0,
    mergedReplies.length,
  );
  const remainingReplyCount = Math.max(
    0,
    totalKnownReplyCount - mergedReplies.length,
  );
  const canExpandMore =
    remainingReplyCount > 0 ||
    (loadedExtraOnce ? hasMoreReplies : previewMeta.hasMore);

  const authorName = resolveCommentAuthorName(comment);
  const timeText = formatRelativeTime(comment.publishedAt || comment.createdAt);
  const rootIsAuthor = isPostAuthorComment(comment, postAuthorUserId);

  // 一级评论点赞切换
  const handleToggleRootLike = async () => {
    if (!requireAuth("登录后即可为评论点赞")) {
      return;
    }
    if (rootLiking) {
      return;
    }
    const prevLiked = rootLiked;
    const prevCount = rootLikeCount;
    const nextAction: "like" | "unlike" = prevLiked ? "unlike" : "like";

    setRootLiking(true);
    setRootLiked(!prevLiked);
    setRootLikeCount(Math.max(0, prevCount + (prevLiked ? -1 : 1)));

    try {
      const res = await likeComment({
        scene,
        commentId: comment.id,
        action: nextAction,
      });
      setRootLiked(res.likedByMe);
      setRootLikeCount(res.likeCount);
    } catch (err) {
      setRootLiked(prevLiked);
      setRootLikeCount(prevCount);
      toast.error(err instanceof ApiError ? err.message : "点赞失败，请重试");
    } finally {
      setRootLiking(false);
    }
  };

  // 二级回复点赞切换
  const handleToggleReplyLike = async (reply: CommentView) => {
    if (!requireAuth("登录后即可为评论点赞")) {
      return;
    }
    if (replyLikingIds.has(reply.id)) {
      return;
    }
    const current = replyLikeOverrides[reply.id] ?? {
      likedByMe: reply.likedByMe,
      likeCount: reply.likeCount,
    };
    const nextAction: "like" | "unlike" = current.likedByMe ? "unlike" : "like";

    setReplyLikingIds((prev) => new Set(prev).add(reply.id));
    setReplyLikeOverrides((prev) => ({
      ...prev,
      [reply.id]: {
        likedByMe: !current.likedByMe,
        likeCount: Math.max(
          0,
          current.likeCount + (current.likedByMe ? -1 : 1),
        ),
      },
    }));

    try {
      const res = await likeComment({
        scene,
        commentId: reply.id,
        action: nextAction,
      });
      setReplyLikeOverrides((prev) => ({
        ...prev,
        [reply.id]: {
          likedByMe: res.likedByMe,
          likeCount: res.likeCount,
        },
      }));
    } catch (err) {
      setReplyLikeOverrides((prev) => ({
        ...prev,
        [reply.id]: current,
      }));
      toast.error(err instanceof ApiError ? err.message : "点赞失败，请重试");
    } finally {
      setReplyLikingIds((prev) => {
        const next = new Set(prev);
        next.delete(reply.id);
        return next;
      });
    }
  };

  // 按需分页加载更多二级回复
  const handleLoadMoreReplies = async () => {
    if (collapsedExtra) {
      setCollapsedExtra(false);
      return;
    }
    if (loadingReplies) {
      return;
    }
    setLoadingReplies(true);
    try {
      const res = await getCommentReplies({
        scene,
        commentId: comment.id,
        cursor: loadedExtraOnce
          ? (replyCursor ?? undefined)
          : (previewMeta.nextCursor ?? undefined),
        rankingContext: replyRankingCtx || previewMeta.rankingContext || undefined,
        pageSize: 10,
      });
      const nextMeta = extractReplyPagination(res);
      setExtraReplies((prev) => {
        const map = new Map<StringID, CommentView>();
        for (const item of prev) {
          map.set(item.id, item);
        }
        for (const item of res.items ?? []) {
          map.set(item.id, item);
        }
        return Array.from(map.values());
      });
      setReplyCursor(nextMeta.nextCursor);
      setReplyRankingCtx(nextMeta.rankingContext);
      setHasMoreReplies(nextMeta.hasMore);
      setLoadedExtraOnce(true);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "加载回复失败，请稍后重试",
      );
    } finally {
      setLoadingReplies(false);
    }
  };

  // 提交楼中楼回复
  const handleSubmitReply = async () => {
    if (!replyTarget) {
      return;
    }
    if (!requireAuth("登录后即可回复评论")) {
      return;
    }
    const trimmed = replyContent.trim();
    if (!trimmed) {
      toast.error("请输入回复内容");
      return;
    }

    setSubmittingReply(true);
    try {
      const res = await createComment({
        scene,
        postId,
        parentId: replyTarget.parentId,
        content: trimmed,
        isAnonymous: replyAnonymous,
      });
      if (res.comment) {
        setCollapsedExtra(false);
        setExtraReplies((prev) => [...prev, res.comment!]);
      }
      setReplyContent("");
      setReplyTarget(null);
      toast.success("回复已发布");
      onAfterMutation();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "回复发布失败，请稍后重试",
      );
    } finally {
      setSubmittingReply(false);
    }
  };

  // 确认删除本人评论或回复
  const handleConfirmDelete = async () => {
    if (!deleteTargetId || deleting) {
      return;
    }
    setDeleting(true);
    try {
      await deleteComment({ scene, commentId: deleteTargetId });
      if (deleteTargetId !== comment.id) {
        setDeletedReplyIds((prev) => new Set(prev).add(deleteTargetId));
      }
      setDeleteTargetId(null);
      toast.success("评论已删除");
      onAfterMutation();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "删除失败，请稍后重试",
      );
    } finally {
      setDeleting(false);
    }
  };

  const openInlineReply = (parentId: StringID, targetName: string) => {
    if (!requireAuth("登录后即可回复评论")) {
      return;
    }
    if (commentsDisabled) {
      toast.info("当前评论功能已关闭");
      return;
    }
    setReplyTarget((prev) =>
      prev?.parentId === parentId ? null : { parentId, targetName },
    );
  };

  return (
    <div
      data-comment-id={comment.id}
      className={cn(
        "border-b border-[#EFF1F3] px-5 py-4 transition-colors last:border-b-0",
        isRootLocated
          ? "bg-[#EFF6FF]/75"
          : hasLocatedChild
            ? "bg-[#EFF6FF]/35"
            : "bg-white",
      )}
    >
      <div className="flex items-start gap-3">
        <CommentAvatar comment={comment} size="md" />

        <div className="min-w-0 flex-1">
          {/* 作者行 + 轻徽标 + 相对时间 + 消息定位角标 */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="truncate text-[14px] font-bold text-[#0F1419]">
                {authorName}
              </span>
              {rootIsAuthor && (
                <span className="rounded bg-[#F2F4F7] px-1.5 py-0.5 text-[10.5px] font-medium leading-none text-[#536471]">
                  作者
                </span>
              )}
              {comment.isPinned && (
                <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10.5px] font-medium leading-none text-[#B45309]">
                  置顶
                </span>
              )}
              {comment.isHot && (
                <span className="rounded bg-[#FFF1F2] px-1.5 py-0.5 text-[10.5px] font-medium leading-none text-[#F43F5E]">
                  热评
                </span>
              )}
              {timeText && (
                <>
                  <span className="text-xs text-[#8B98A5]">·</span>
                  <span className="text-[12.5px] text-[#8B98A5]">
                    {timeText}
                  </span>
                </>
              )}
            </div>

            {isRootLocated && (
              <span className="inline-flex shrink-0 items-center rounded-md bg-[#DBEAFE] px-2 py-0.5 text-[11px] font-medium text-[#2563EB]">
                消息定位
              </span>
            )}
          </div>

          {/* 评论正文 */}
          <p className="mt-1.5 whitespace-pre-wrap break-words text-[14.5px] leading-[1.68] text-[#0F1419]">
            {comment.content}
          </p>

          {/* 一级评论轻互动行 */}
          <div className="mt-2.5 flex items-center gap-5 text-[12.5px] text-[#8B98A5] tabular-nums">
            <button
              type="button"
              onClick={() => void handleToggleRootLike()}
              disabled={rootLiking}
              className={cn(
                "inline-flex items-center gap-1 transition-colors",
                rootLiked
                  ? "font-medium text-[#F43F5E]"
                  : "hover:text-[#F43F5E]",
              )}
            >
              <Heart
                className={cn(
                  "h-3.5 w-3.5",
                  rootLiked && "fill-[#F43F5E] text-[#F43F5E]",
                )}
              />
              <span>
                {rootLikeCount > 0 ? formatCompactCount(rootLikeCount) : "赞"}
              </span>
            </button>

            {comment.canReply !== false && !commentsDisabled && (
              <button
                type="button"
                onClick={() => openInlineReply(comment.id, authorName)}
                className="inline-flex items-center gap-1 transition-colors hover:text-[#2563EB]"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>回复</span>
              </button>
            )}

            {(comment.isMine || comment.canDelete) && (
              <button
                type="button"
                onClick={() => setDeleteTargetId(comment.id)}
                className="inline-flex items-center gap-1 transition-colors hover:text-[#F43F5E]"
              >
                <Trash2 className="h-3 w-3" />
                <span>删除</span>
              </button>
            )}
          </div>

          {/* 软灰 #F7F8FA 无重边框内嵌楼中楼回复块 */}
          {(mergedReplies.length > 0 || canExpandMore) && (
            <div className="mt-3 rounded-xl bg-[#F7F8FA] px-3.5 py-3">
              {mergedReplies.length > 0 && (
                <div className="space-y-3">
                  {mergedReplies.map((reply) => {
                    const replyAuthorName = resolveCommentAuthorName(reply);
                    const replyTime = formatRelativeTime(
                      reply.publishedAt || reply.createdAt,
                    );
                    const replyLikeState = replyLikeOverrides[reply.id] ?? {
                      likedByMe: reply.likedByMe,
                      likeCount: reply.likeCount,
                    };
                    const isReplyLocated = locateCommentId === reply.id;
                    const replyIsAuthor = isPostAuthorComment(
                      reply,
                      postAuthorUserId,
                    );

                    return (
                      <div
                        key={reply.id}
                        data-comment-id={reply.id}
                        className={cn(
                          "rounded-lg transition-colors",
                          isReplyLocated && "bg-[#EFF6FF] p-2.5",
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5 text-[13px] leading-snug">
                              <span className="font-semibold text-[#0F1419]">
                                {replyAuthorName}
                              </span>
                              {replyIsAuthor && (
                                <span className="rounded bg-[#E5E7EB]/80 px-1.5 py-0.5 text-[10px] font-medium leading-none text-[#536471]">
                                  作者
                                </span>
                              )}
                              {reply.replyTo?.displayName && (
                                <>
                                  <span className="text-[#8B98A5]">回复</span>
                                  <span className="font-medium text-[#536471]">
                                    {reply.replyTo.displayName}
                                  </span>
                                </>
                              )}
                              {replyTime && (
                                <>
                                  <span className="text-[#8B98A5]">·</span>
                                  <span className="text-[12px] text-[#8B98A5]">
                                    {replyTime}
                                  </span>
                                </>
                              )}
                              {isReplyLocated && (
                                <span className="inline-flex items-center rounded bg-[#DBEAFE] px-1.5 py-0.5 text-[10.5px] font-medium text-[#2563EB]">
                                  消息定位
                                </span>
                              )}
                            </div>

                            <p className="mt-1 whitespace-pre-wrap break-words text-[13.5px] leading-[1.6] text-[#0F1419]">
                              {reply.content}
                            </p>

                            <div className="mt-1.5 flex items-center gap-4 text-[12px] text-[#8B98A5]">
                              {reply.canReply !== false && !commentsDisabled && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    openInlineReply(reply.id, replyAuthorName)
                                  }
                                  className="transition-colors hover:text-[#2563EB]"
                                >
                                  回复
                                </button>
                              )}
                              {(reply.isMine || reply.canDelete) && (
                                <button
                                  type="button"
                                  onClick={() => setDeleteTargetId(reply.id)}
                                  className="transition-colors hover:text-[#F43F5E]"
                                >
                                  删除
                                </button>
                              )}
                            </div>
                          </div>

                          {/* 右侧轻量点赞图标 + 数字（对齐 V2 详情图楼中楼设计） */}
                          <button
                            type="button"
                            onClick={() => void handleToggleReplyLike(reply)}
                            disabled={replyLikingIds.has(reply.id)}
                            aria-label={
                              replyLikeState.likedByMe ? "取消点赞" : "点赞回复"
                            }
                            className={cn(
                              "mt-0.5 inline-flex shrink-0 items-center gap-1 text-[12px] tabular-nums transition-colors",
                              replyLikeState.likedByMe
                                ? "font-medium text-[#F43F5E]"
                                : "text-[#8B98A5] hover:text-[#F43F5E]",
                            )}
                          >
                            <Heart
                              className={cn(
                                "h-3.5 w-3.5",
                                replyLikeState.likedByMe &&
                                  "fill-[#F43F5E] text-[#F43F5E]",
                              )}
                            />
                            {replyLikeState.likeCount > 0 && (
                              <span>
                                {formatCompactCount(replyLikeState.likeCount)}
                              </span>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* 展开更多回复 / 收起 */}
              {(canExpandMore ||
                (extraReplies.length > 0 && !collapsedExtra)) && (
                <div
                  className={cn(
                    "flex items-center gap-4",
                    mergedReplies.length > 0 &&
                      "mt-2.5 border-t border-[#EFF1F3] pt-2.5",
                  )}
                >
                  {canExpandMore && (
                    <button
                      type="button"
                      disabled={loadingReplies}
                      onClick={() => void handleLoadMoreReplies()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#2563EB] transition-colors hover:text-[#1D4ED8] disabled:opacity-60"
                    >
                      {loadingReplies ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>正在加载回复...</span>
                        </>
                      ) : (
                        <>
                          <span>
                            {remainingReplyCount > 0
                              ? `展开更多 ${remainingReplyCount} 条回复`
                              : "展开更多回复"}
                          </span>
                          <ChevronDown className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                  )}

                  {extraReplies.length > 0 && !collapsedExtra && (
                    <button
                      type="button"
                      onClick={() => setCollapsedExtra(true)}
                      className="inline-flex items-center gap-0.5 text-xs text-[#8B98A5] transition-colors hover:text-[#0F1419]"
                    >
                      <span>收起</span>
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 内联楼中楼回复输入框 */}
          {replyTarget && (
            <div className="mt-3 rounded-xl border border-[#EFF1F3] bg-[#F7F8FA] p-3">
              <div className="mb-1.5 flex items-center justify-between text-xs text-[#536471]">
                <span>
                  回复{" "}
                  <strong className="text-[#0F1419]">
                    {replyTarget.targetName}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setReplyTarget(null)}
                  className="text-[#8B98A5] hover:text-[#0F1419]"
                >
                  取消
                </button>
              </div>

              <Textarea
                value={replyContent}
                onChange={(e) => setReplyContent(e.target.value)}
                placeholder={`回复 ${replyTarget.targetName}...`}
                maxLength={500}
                rows={2}
                className="min-h-[64px] resize-none rounded-lg border-[#EFF1F3] bg-white text-[13.5px] text-[#0F1419] placeholder:text-[#8B98A5] focus-visible:border-[#2563EB]/40 focus-visible:ring-0"
              />

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Switch
                    id={`reply-anon-${comment.id}`}
                    checked={replyAnonymous}
                    onCheckedChange={setReplyAnonymous}
                  />
                  <Label
                    htmlFor={`reply-anon-${comment.id}`}
                    className="cursor-pointer text-xs font-normal text-[#536471]"
                  >
                    匿名回复
                  </Label>
                </div>

                <Button
                  size="sm"
                  disabled={submittingReply || !replyContent.trim()}
                  onClick={() => void handleSubmitReply()}
                  className="h-8 gap-1 rounded-full bg-[#2563EB] px-3.5 text-xs font-medium text-white hover:bg-[#1D4ED8]"
                >
                  {submittingReply ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3 w-3" />
                  )}
                  发送
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 删除评论二次确认弹窗 */}
      <Dialog
        open={Boolean(deleteTargetId)}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTargetId(null);
          }
        }}
      >
        <DialogContent className="max-w-sm rounded-2xl border-[#EFF1F3]">
          <DialogHeader>
            <DialogTitle className="text-[#0F1419]">
              确认删除这条评论？
            </DialogTitle>
            <DialogDescription className="text-[#536471]">
              删除后该评论将立即不可见且无法恢复。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={deleting}
              onClick={() => setDeleteTargetId(null)}
              className="rounded-full border-[#EFF1F3]"
            >
              取消
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={deleting}
              onClick={() => void handleConfirmDelete()}
              className="rounded-full bg-[#F43F5E] hover:bg-[#E11D48]"
            >
              {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              确认删除
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
