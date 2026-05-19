import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Eye,
  Heart,
  Link2,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Trash2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import type { CommunityScene, PostDetailVO, StringID } from "@/types";
import {
  ApiError,
  deletePost,
  flushEvents,
  getFeed,
  getPostDetail,
  togglePostLike,
  trackPostFinishRead,
  trackPostLike,
  trackPostStay,
  trackPostView,
} from "@/api";
import { queryClient, queryKeys } from "@/lib/queryClient";
import {
  cn,
  formatCompactCount,
  formatRelativeTime,
  generateFeedSessionId,
  getAvatarFallback,
  isValidStringID,
} from "@/lib/utils";
import { useAuthStore, useSpaceStore } from "@/stores";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Skeleton,
} from "@/components/ui";
import { PostMediaGrid } from "@/components/feed/PostMediaGrid";
import {
  extractDetailImages,
  extractDetailVideo,
  formatDetailDateTime,
  parseServerLikeCount,
  resolveCardPostId,
  resolvePostAuthorInfo,
  shouldShowSeparateTitle,
} from "@/components/feed/coverStyles";
import { CommentSection } from "@/components/comments/CommentSection";

interface DetailRouteState {
  fromScene?: CommunityScene;
}

/** 规范化渲染动态正文：保留段落与列表清晰阅读节奏 */
function renderFormattedParagraphs(content: string) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: Array<{ kind: "bullet" | "paragraph"; text: string }> = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      continue;
    }
    if (/^([•·\-*])\s+/.test(trimmed)) {
      blocks.push({
        kind: "bullet",
        text: trimmed.replace(/^([•·\-*])\s+/, ""),
      });
    } else {
      blocks.push({ kind: "paragraph", text: trimmed });
    }
  }

  return (
    <div className="space-y-3 text-[15.5px] leading-[1.8] text-[#0F1419]">
      {blocks.map((block, index) =>
        block.kind === "bullet" ? (
          <div key={index} className="flex items-start gap-2.5 pl-1">
            <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#0F1419]" />
            <p className="flex-1 whitespace-pre-wrap break-words">
              {block.text}
            </p>
          </div>
        ) : (
          <p key={index} className="whitespace-pre-wrap break-words">
            {block.text}
          </p>
        ),
      )}
    </div>
  );
}

/**
 * V2 单栏动态详情与自然评论流：
 * - 居中 660px 单栏主阅读区（吸顶返回条 + 动态主体 + 自适应媒体网格 + 均匀互动栏 + 正下方全宽评论区）
 * - 右侧 280px 轻上下文栏（仅展示后端真实存在的作者头像/昵称/空间，绝不虚构关注按钮；下方展示同频道真实热门动态）
 */
export function PostDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const { requireAuth } = useAuthStore();
  const { currentSpaceId } = useSpaceStore();

  const routeState = (location.state as DetailRouteState | null) ?? null;
  const queryScene = searchParams.get("scene");
  const scene: CommunityScene =
    queryScene === "featured" || routeState?.fromScene === "featured"
      ? "featured"
      : "discover";
  const locateCommentId = searchParams.get("commentId");
  const postId: StringID = id ?? "";
  const hasValidPostId = isValidStringID(postId);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [commentTotal, setCommentTotal] = useState<number | null>(null);

  const readEndRef = useRef<HTMLDivElement | null>(null);
  const commentInputRef = useRef<HTMLTextAreaElement | null>(null);
  const finishReadSentRef = useRef(false);

  // 拉取单帖完整详情（支持游客与登录态）
  const detailQueryKey = queryKeys.postDetail(postId);
  const detailQuery = useQuery({
    queryKey: detailQueryKey,
    queryFn: () => getPostDetail(postId),
    enabled: hasValidPostId,
    staleTime: 30 * 1000,
  });

  // 为右侧「更多热门动态」按帖子与频道维度生成独立稳定 session_id（登录态必填且避免游客态复用空桶）
  const relatedSessionId = useMemo(
    () => generateFeedSessionId("rel"),
    [postId, scene, currentSpaceId],
  );

  // 右侧「更多热门动态」真实拉取（复用 Feed 接口，排除当前帖）
  const relatedFeedQuery = useQuery({
    queryKey: [
      "community",
      "detail-related",
      scene,
      currentSpaceId ?? "",
      relatedSessionId,
    ],
    queryFn: () =>
      getFeed({
        scene,
        session_id: relatedSessionId,
        page_index: 0,
        page_size: 6,
      }),
    staleTime: 2 * 60 * 1000,
    retry: false,
  });

  const post = detailQuery.data;

  // 完读埋点（单次访问去重，兼容滚至正文底部与视频完播 ≥80%）
  const markFinishRead = useCallback(() => {
    if (!hasValidPostId || finishReadSentRef.current) {
      return;
    }
    finishReadSentRef.current = true;
    trackPostFinishRead(postId, scene);
  }, [hasValidPostId, postId, scene]);

  // 切换帖子时复位完读标记与评论总数
  useEffect(() => {
    finishReadSentRef.current = false;
    setCommentTotal(null);
  }, [postId]);

  // 深度阅读埋点闭环：3 秒有效阅读 + 离开时精准上报活跃停留时长
  useEffect(() => {
    if (!hasValidPostId || !post) {
      return;
    }

    let accumulatedMs = 0;
    let visibleStartMs: number | null =
      document.visibilityState === "visible" ? Date.now() : null;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        if (visibleStartMs !== null) {
          accumulatedMs += Date.now() - visibleStartMs;
          visibleStartMs = null;
        }
      } else {
        visibleStartMs = Date.now();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    const viewTimer = window.setTimeout(() => {
      trackPostView(postId, scene);
    }, 3000);

    return () => {
      window.clearTimeout(viewTimer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (visibleStartMs !== null) {
        accumulatedMs += Date.now() - visibleStartMs;
      }
      const durationSec = Math.round(accumulatedMs / 1000);
      if (durationSec >= 1) {
        trackPostStay(postId, durationSec, scene);
        flushEvents(false);
      }
    };
  }, [hasValidPostId, post?.id, postId, scene]);

  // 正文底部哨兵曝光自动触发完读埋点
  useEffect(() => {
    const sentinel = readEndRef.current;
    if (!sentinel || !post || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          markFinishRead();
          observer.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [markFinishRead, post]);

  // 帖子详情点赞乐观切换
  const likeMutation = useMutation({
    mutationFn: (action: "like" | "unlike") =>
      togglePostLike({ post_id: postId, action, scene }),
    onMutate: async (action) => {
      await queryClient.cancelQueries({ queryKey: detailQueryKey });
      const previous = queryClient.getQueryData<PostDetailVO>(detailQueryKey);

      queryClient.setQueryData<PostDetailVO>(detailQueryKey, (old) => {
        if (!old) {
          return old;
        }
        const nextLiked = action === "like";
        return {
          ...old,
          is_liked: nextLiked,
          display_like_count: Math.max(
            0,
            (old.display_like_count ?? 0) + (nextLiked ? 1 : -1),
          ),
        };
      });

      return { previous };
    },
    onSuccess: (res, action) => {
      trackPostLike(postId, action, scene);
      queryClient.setQueryData<PostDetailVO>(detailQueryKey, (old) => {
        if (!old) {
          return old;
        }
        return {
          ...old,
          is_liked: res.is_liked,
          display_like_count: parseServerLikeCount(
            res.display_like_count,
            old.display_like_count,
          ),
        };
      });
      void queryClient.invalidateQueries({ queryKey: ["community", "feed"] });
    },
    onError: (err, _action, context) => {
      if (context?.previous) {
        queryClient.setQueryData(detailQueryKey, context.previous);
      }
      toast.error(err instanceof ApiError ? err.message : "操作失败，请重试");
    },
  });

  // 作者删除自有动态
  const deleteMutation = useMutation({
    mutationFn: () => deletePost(postId),
    onSuccess: () => {
      setDeleteDialogOpen(false);
      toast.success("动态已删除");
      void queryClient.invalidateQueries({ queryKey: ["community", "feed"] });
      navigate(scene === "featured" ? "/featured" : "/", { replace: true });
    },
    onError: (err) => {
      toast.error(
        err instanceof ApiError ? err.message : "删除失败，请稍后重试",
      );
    },
  });

  const handleToggleLike = () => {
    if (!post || likeMutation.isPending) {
      return;
    }
    if (!requireAuth("登录后即可为这条动态点赞")) {
      return;
    }
    likeMutation.mutate(post.is_liked ? "unlike" : "like");
  };

  const handleCopyLink = async () => {
    const cleanUrl = `${window.location.origin}/posts/${encodeURIComponent(postId)}${scene === "featured" ? "?scene=featured" : ""}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cleanUrl);
      } else {
        const temp = document.createElement("textarea");
        temp.value = cleanUrl;
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        document.body.removeChild(temp);
      }
      setCopiedLink(true);
      toast.success("链接已复制到剪贴板");
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      toast.error("复制失败，请手动复制地址栏链接");
    }
  };

  const handleJumpToComments = () => {
    const el = document.getElementById("post-comments");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => {
      commentInputRef.current?.focus();
    }, 300);
  };

  const handleGoBack = () => {
    if (routeState?.fromScene) {
      navigate(-1);
      return;
    }
    navigate(scene === "featured" ? "/featured" : "/");
  };

  const authorInfo = useMemo(
    () => (post ? resolvePostAuthorInfo(post) : null),
    [post],
  );
  const detailImages = useMemo(
    () => (post ? extractDetailImages(post) : []),
    [post],
  );
  const detailVideo = useMemo(
    () =>
      post
        ? extractDetailVideo(post)
        : { videoUrl: null, posterUrl: null, duration: undefined },
    [post],
  );
  const relativeTimeText = post
    ? formatRelativeTime(post.published_at || post.created_at)
    : "";
  const fullDateTimeText = post
    ? formatDetailDateTime(post.published_at || post.created_at)
    : "";
  const isOwner = Boolean(post && (post.isSelf || post.author?.isSelf));

  // 同频道更多热门动态（剔除当前帖子）
  const hotPosts = useMemo(() => {
    const list = relatedFeedQuery.data?.list ?? [];
    return list
      .filter((item) => resolveCardPostId(item) !== postId)
      .slice(0, 4);
  }, [postId, relatedFeedQuery.data]);

  if (!hasValidPostId) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
        <AlertCircle className="h-8 w-8 text-[#F43F5E]" />
        <h2 className="mt-3 text-base font-semibold text-[#0F1419]">
          无效的动态地址
        </h2>
        <p className="mt-1 text-xs text-[#8B98A5]">
          请检查访问链接是否正确，或返回时间流浏览最新动态。
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate("/")}
          className="mt-4 rounded-full border-[#EFF1F3]"
        >
          返回推荐流
        </Button>
      </div>
    );
  }

  const showTitle = Boolean(
    post && shouldShowSeparateTitle(post.title, post.content),
  );

  return (
    <div className="flex min-h-screen w-full items-start">
      {/* 居中 660px 单栏主阅读区 + 正下方单列评论流 */}
      <div className="min-h-screen w-full min-w-0 bg-white lg:max-w-[660px] lg:border-x lg:border-[#EFF1F3]">
        {/* 吸顶顶栏：← 动态详情 + 右上 ··· 更多菜单 */}
        <header className="sticky top-[52px] z-20 flex h-[52px] items-center justify-between border-b border-[#EFF1F3] bg-white/92 px-5 backdrop-blur-md lg:top-0">
          <button
            type="button"
            onClick={handleGoBack}
            className="inline-flex items-center gap-2.5 text-[16px] font-bold text-[#0F1419] transition-colors hover:text-[#2563EB]"
          >
            <ArrowLeft className="h-[19px] w-[19px]" />
            <span>动态详情</span>
          </button>

          {post && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="更多操作"
                  className="flex h-8 w-8 items-center justify-center rounded-full text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419] focus:outline-none"
                >
                  <MoreHorizontal className="h-[19px] w-[19px]" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-36 rounded-xl border-[#EFF1F3] shadow-lg"
              >
                {isOwner && (
                  <>
                    <DropdownMenuItem
                      onClick={() =>
                        navigate(`/compose/${encodeURIComponent(postId)}`)
                      }
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      编辑
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setDeleteDialogOpen(true)}
                      className="text-[#F43F5E] focus:bg-[#FFF1F2] focus:text-[#F43F5E]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除
                    </DropdownMenuItem>
                    <DropdownMenuSeparator className="bg-[#EFF1F3]" />
                  </>
                )}
                <DropdownMenuItem onClick={() => void handleCopyLink()}>
                  <Link2 className="h-3.5 w-3.5" />
                  复制链接
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </header>

        {/* 主动态正文区 */}
        {detailQuery.isLoading ? (
          <div className="space-y-4 px-5 py-6">
            <div className="flex items-center gap-3">
              <Skeleton className="h-11 w-11 rounded-full bg-[#F2F4F7]" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-28 bg-[#F2F4F7]" />
                <Skeleton className="h-3 w-40 bg-[#F7F8FA]" />
              </div>
            </div>
            <div className="space-y-2.5 pt-2">
              <Skeleton className="h-4 w-full bg-[#F2F4F7]" />
              <Skeleton className="h-4 w-11/12 bg-[#F2F4F7]" />
              <Skeleton className="h-4 w-3/4 bg-[#F7F8FA]" />
            </div>
            <Skeleton className="aspect-[16/10] w-full rounded-xl bg-[#F2F4F7]" />
          </div>
        ) : detailQuery.isError || !post ? (
          <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#FFF1F2] text-[#F43F5E]">
              <AlertCircle className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-[15.5px] font-semibold text-[#0F1419]">
              动态加载失败或已不存在
            </h2>
            <p className="mt-1 max-w-sm text-xs leading-relaxed text-[#8B98A5]">
              {detailQuery.error instanceof ApiError
                ? detailQuery.error.message
                : "该动态可能已被删除或暂不可见。"}
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <Button
                variant="outline"
                size="sm"
                onClick={handleGoBack}
                className="rounded-full border-[#EFF1F3]"
              >
                返回上页
              </Button>
              <Button
                size="sm"
                onClick={() => void detailQuery.refetch()}
                className="rounded-full bg-[#0F1419] text-white hover:bg-[#272C30]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                重试
              </Button>
            </div>
          </div>
        ) : (
          <>
            <article className="px-5 pb-4 pt-5">
              {/* 作者头部信息 */}
              {authorInfo && (
                <div className="flex items-center gap-3">
                  {authorInfo.isAnonymous ? (
                    <span
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#F2F4F7] text-[#8B98A5]"
                      aria-label="匿名用户"
                    >
                      <UserRound className="h-5 w-5" />
                    </span>
                  ) : (
                    <Avatar className="h-11 w-11 shrink-0 border border-[#EFF1F3]">
                      {authorInfo.avatarUrl ? (
                        <AvatarImage
                          src={authorInfo.avatarUrl}
                          alt={authorInfo.displayName}
                        />
                      ) : null}
                      <AvatarFallback className="bg-[#F2F4F7] text-sm font-semibold text-[#0F1419]">
                        {getAvatarFallback(authorInfo.displayName)}
                      </AvatarFallback>
                    </Avatar>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-[15.5px] font-bold text-[#0F1419]">
                        {authorInfo.displayName}
                      </span>
                      {post.is_pinned && (
                        <span className="rounded bg-[#F2F4F7] px-1.5 py-0.5 text-[11px] font-medium leading-none text-[#536471]">
                          置顶
                        </span>
                      )}
                      {post.is_featured && (
                        <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[11px] font-medium leading-none text-[#B45309]">
                          精选
                        </span>
                      )}
                      {authorInfo.isAnonymous && (
                        <span className="rounded bg-[#F2F4F7] px-1.5 py-0.5 text-[11px] font-medium leading-none text-[#536471]">
                          匿名发布
                        </span>
                      )}
                    </div>

                    <p
                      className="mt-0.5 truncate text-[12.5px] text-[#8B98A5]"
                      title={fullDateTimeText || undefined}
                    >
                      {relativeTimeText && <span>{relativeTimeText}</span>}
                      {relativeTimeText && authorInfo.spaceName && (
                        <span className="mx-1.5">·</span>
                      )}
                      {authorInfo.spaceName && (
                        <span>来自 {authorInfo.spaceName}</span>
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* 若标题与正文不重复则自然展示标题 */}
              {showTitle && (
                <h1 className="mt-4 text-[19px] font-bold leading-[1.4] tracking-[-0.01em] text-[#0F1419]">
                  {post.title}
                </h1>
              )}

              {/* 导语摘要（与正文不重复时轻巧呈现） */}
              {post.summary &&
                post.summary.trim() &&
                post.post_type !== 2 &&
                !post.content.trim().startsWith(post.summary.trim()) && (
                  <blockquote className="mt-3.5 rounded-xl border-l-[3px] border-[#2563EB]/60 bg-[#F7F8FA] px-3.5 py-2.5 text-[14px] leading-relaxed text-[#536471]">
                    {post.summary}
                  </blockquote>
                )}

              {/* 完整正文段落 */}
              {post.content && post.content.trim() ? (
                <div className={cn(showTitle ? "mt-3" : "mt-4")}>
                  {renderFormattedParagraphs(post.content)}
                </div>
              ) : (
                <p className="mt-4 text-[15.5px] leading-[1.8] text-[#0F1419]">
                  {post.title}
                </p>
              )}

              {/* 蓝色 #话题 标签 */}
              {post.tags && post.tags.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  {post.tags.map((tag) => (
                    <span
                      key={tag.id}
                      className="text-[14.5px] font-normal text-[#2563EB]"
                    >
                      #{tag.name}
                    </span>
                  ))}
                </div>
              )}

              {/* 自适应真实媒体排版（支持 1/2/3/4/9 宫格大图灯箱与视频完播埋点） */}
              <PostMediaGrid
                postId={postId}
                title={post.title}
                images={detailImages}
                videoUrl={detailVideo.videoUrl}
                videoPoster={detailVideo.posterUrl}
                videoDuration={detailVideo.duration}
                coverBackgroundColor={
                  post.post_type === 2 || post.cover_type === 2
                    ? post.cover_background_color
                    : null
                }
                coverText={post.cover_text || post.summary}
                onVideoFinishRead={markFinishRead}
                className="mt-4"
              />

              {/* 完读滚动哨兵 */}
              <div ref={readEndRef} className="h-2 w-full" aria-hidden="true" />
            </article>

            {/* 均匀三段互动栏：点赞 | 评论 | 复制链接 */}
            <div className="grid grid-cols-3 border-y border-[#EFF1F3] px-2 py-1.5 text-[13.5px] text-[#536471] tabular-nums">
              <button
                type="button"
                onClick={handleToggleLike}
                disabled={likeMutation.isPending}
                className={cn(
                  "flex h-9 items-center justify-center gap-1.5 rounded-lg transition-colors",
                  post.is_liked
                    ? "font-semibold text-[#F43F5E] hover:bg-[#FFF1F2]"
                    : "hover:bg-[#F7F8FA] hover:text-[#F43F5E]",
                )}
              >
                <Heart
                  className={cn(
                    "h-[17px] w-[17px] transition-transform active:scale-125",
                    post.is_liked && "fill-[#F43F5E] text-[#F43F5E]",
                  )}
                />
                <span>{formatCompactCount(post.display_like_count)} 赞</span>
              </button>

              <button
                type="button"
                onClick={handleJumpToComments}
                className="flex h-9 items-center justify-center gap-1.5 rounded-lg transition-colors hover:bg-[#F7F8FA] hover:text-[#2563EB]"
              >
                <MessageCircle className="h-[17px] w-[17px]" />
                <span>
                  {commentTotal !== null
                    ? `${formatCompactCount(commentTotal)} 条评论`
                    : "参与评论"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="flex h-9 items-center justify-center gap-1.5 rounded-lg transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-[17px] w-[17px] text-[#10B981]" />
                    <span className="text-[#10B981]">已复制</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-[17px] w-[17px]" />
                    <span>复制链接</span>
                  </>
                )}
              </button>
            </div>

            {/* 正文正下方无缝衔接全宽单列评论流 */}
            <CommentSection
              postId={postId}
              scene={scene}
              postAuthorUserId={post.source_author_user_id}
              postCommentsEnabled={post.comments_enabled !== false}
              locateCommentId={locateCommentId}
              onTotalCountChange={setCommentTotal}
              composerRef={commentInputRef}
            />
          </>
        )}
      </div>

      {/* 右侧 280px 轻上下文栏（仅展示真实后端字段，绝不虚构关注按钮） */}
      <aside
        aria-label="动态上下文信息"
        className="hidden w-[330px] shrink-0 px-6 py-5 xl:block"
      >
        <div className="sticky top-5 w-[280px] space-y-4">
          {/* 卡片 1：真实作者信息卡 */}
          {post && authorInfo && (
            <section className="rounded-2xl bg-[#F7F8FA] p-5">
              <div className="flex items-center gap-3">
                {authorInfo.isAnonymous ? (
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-[#8B98A5]">
                    <UserRound className="h-5 w-5" />
                  </span>
                ) : (
                  <Avatar className="h-12 w-12 shrink-0 border border-[#EFF1F3]">
                    {authorInfo.avatarUrl ? (
                      <AvatarImage
                        src={authorInfo.avatarUrl}
                        alt={authorInfo.displayName}
                      />
                    ) : null}
                    <AvatarFallback className="bg-white text-sm font-semibold text-[#0F1419]">
                      {getAvatarFallback(authorInfo.displayName)}
                    </AvatarFallback>
                  </Avatar>
                )}

                <div className="min-w-0">
                  <p className="truncate text-[15px] font-bold text-[#0F1419]">
                    {authorInfo.displayName}
                  </p>
                  {authorInfo.spaceName ? (
                    <span className="mt-1 inline-flex items-center rounded-full bg-white px-2.5 py-0.5 text-[11.5px] font-medium text-[#536471]">
                      {authorInfo.spaceName}
                    </span>
                  ) : authorInfo.isAnonymous ? (
                    <span className="mt-1 inline-flex items-center rounded-full bg-white px-2.5 py-0.5 text-[11.5px] font-medium text-[#8B98A5]">
                      匿名发布
                    </span>
                  ) : null}
                </div>
              </div>

              {(fullDateTimeText ||
                (post.stats && post.stats.valid_view_count > 0)) && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EFF1F3] pt-3 text-[12px] text-[#8B98A5] tabular-nums">
                  {fullDateTimeText && <span>发布于 {fullDateTimeText}</span>}
                  {post.stats && post.stats.valid_view_count > 0 && (
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5" />
                      {formatCompactCount(post.stats.valid_view_count)} 阅读
                    </span>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 卡片 2：更多热门动态（真实 Feed 接口） */}
          <section className="rounded-2xl bg-[#F7F8FA] p-4">
            <h2 className="text-[15px] font-bold text-[#0F1419]">
              更多热门动态
            </h2>

            {relatedFeedQuery.isLoading ? (
              <div className="mt-3 space-y-3">
                <Skeleton className="h-4 w-full bg-[#E5E7EB]" />
                <Skeleton className="h-4 w-5/6 bg-[#E5E7EB]" />
                <Skeleton className="h-4 w-4/5 bg-[#E5E7EB]" />
              </div>
            ) : hotPosts.length > 0 ? (
              <ul className="mt-3 space-y-2.5">
                {hotPosts.map((item) => {
                  const targetId = resolveCardPostId(item);
                  const label = (
                    item.title ||
                    item.content ||
                    "查看动态详情"
                  ).trim();
                  return (
                    <li key={targetId}>
                      <Link
                        to={`/posts/${encodeURIComponent(targetId)}?scene=${scene}`}
                        className="block line-clamp-2 text-[13.5px] leading-snug text-[#536471] transition-colors hover:text-[#2563EB]"
                      >
                        {label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-2.5 text-xs text-[#8B98A5]">暂无更多动态推荐</p>
            )}
          </section>
        </div>
      </aside>

      {/* 删除动态二次确认弹窗 */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="max-w-sm rounded-2xl border-[#EFF1F3]">
          <DialogHeader>
            <DialogTitle className="text-[#0F1419]">
              确认删除这条动态？
            </DialogTitle>
            <DialogDescription className="text-[#536471]">
              删除后动态将立即从时间流下架且无法恢复。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-2">
            <Button
              variant="outline"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() => setDeleteDialogOpen(false)}
              className="rounded-full border-[#EFF1F3]"
            >
              取消
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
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

export default PostDetailPage;
