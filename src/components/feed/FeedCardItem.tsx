import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Heart,
  Link2,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Share,
  Trash2,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import type { CommunityScene, FeedCard, StringID } from "@/types";
import { trackPostClick, useExposureTracker } from "@/api";
import { cn, formatCompactCount, getAvatarFallback } from "@/lib/utils";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui";
import {
  extractCardImages,
  extractCardVideo,
  resolveCardPostId,
  resolveCardTimeText,
  resolvePostAuthorInfo,
  shouldShowSeparateTitle,
} from "./coverStyles";
import { PostMediaGrid } from "./PostMediaGrid";

export interface FeedCardItemProps {
  card: FeedCard;
  scene: CommunityScene;
  sessionId: string;
  /** 从批量评论摘要接口补齐的评论数（游客态为 undefined） */
  commentCount?: number;
  /** 当前点赞请求是否进行中 */
  isLiking?: boolean;
  /** 点击条目进入帖子详情 */
  onOpenPost: (postId: StringID) => void;
  /** 点击心形切换点赞态 */
  onToggleLike: (card: FeedCard) => void;
  /** 点击话题链接快速筛选 */
  onSelectTag?: (tagId: StringID, tagName?: string) => void;
  /** 作者本人请求删除帖子回调 */
  onRequestDelete?: (card: FeedCard) => void;
}

/**
 * V2 微博/即刻风单列时间流条目：
 * - 极简 1px #EFF1F3 分割线堆叠，彻底告别僵硬双列博客卡片
 * - 内置曝光追踪（≥50% 持续 1s）与点击埋点保持推荐算法闭环
 * - 支持正文超 5 行展开全文、蓝色 #话题筛选、自适应真实媒体网格与右侧更多菜单
 */
export function FeedCardItem({
  card,
  scene,
  sessionId,
  commentCount,
  isLiking = false,
  onOpenPost,
  onToggleLike,
  onSelectTag,
  onRequestDelete,
}: FeedCardItemProps) {
  const navigate = useNavigate();
  const postId = resolveCardPostId(card);
  const author = resolvePostAuthorInfo(card);
  const timeText = resolveCardTimeText(card);
  const images = extractCardImages(card);
  const { videoUrl, posterUrl, duration } = extractCardVideo(card);

  const [expanded, setExpanded] = useState(false);
  const [isTruncated, setIsTruncated] = useState(false);
  const bodyTextRef = useRef<HTMLParagraphElement | null>(null);

  // 挂载单条曝光追踪：可见面积 ≥50% 连续 1 秒自动上报 community_post_exposure
  const exposureRef = useExposureTracker({
    postId,
    scene,
    sessionId,
  });

  const rawBody = (card.content || card.summary || "").trim();
  const showTitle = shouldShowSeparateTitle(card.title, rawBody);
  const displayBody = rawBody || card.title;
  const isLiked = Boolean(card.is_liked);
  const isOwner = Boolean(card.isSelf || card.author?.isSelf);

  // 实测正文是否超出 5 行以决定是否展示「展开全文」
  useEffect(() => {
    const el = bodyTextRef.current;
    if (!el || expanded) {
      return;
    }
    setIsTruncated(el.scrollHeight > el.clientHeight + 2);
  }, [displayBody, expanded]);

  const handleOpenDetail = () => {
    trackPostClick(postId, scene, sessionId);
    onOpenPost(postId);
  };

  const handleLikeClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    onToggleLike(card);
  };

  const handleCommentClick = (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    trackPostClick(postId, scene, sessionId);
    onOpenPost(postId);
  };

  const handleCopyShareLink = async (event?: MouseEvent) => {
    event?.stopPropagation();
    const shareUrl = `${window.location.origin}/posts/${encodeURIComponent(postId)}${scene === "featured" ? "?scene=featured" : ""}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const temp = document.createElement("textarea");
        temp.value = shareUrl;
        temp.style.position = "fixed";
        temp.style.opacity = "0";
        document.body.appendChild(temp);
        temp.select();
        document.execCommand("copy");
        document.body.removeChild(temp);
      }
      toast.success("动态链接已复制");
    } catch {
      toast.error("复制失败，请稍后重试");
    }
  };

  const handleTagClick = (
    event: MouseEvent<HTMLButtonElement>,
    tagId: StringID,
    tagName: string,
  ) => {
    event.stopPropagation();
    onSelectTag?.(tagId, tagName);
  };

  return (
    <article
      ref={exposureRef}
      onClick={handleOpenDetail}
      className="cursor-pointer border-b border-[#EFF1F3] bg-white px-5 py-4 transition-colors hover:bg-[#FAFAFA]/75"
    >
      <div className="flex items-start gap-3">
        {/* 左侧 40px 圆形头像 */}
        {author.isAnonymous ? (
          <span
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F2F4F7] text-[#8B98A5]"
            aria-label="匿名用户"
          >
            <UserRound className="h-5 w-5" />
          </span>
        ) : (
          <Avatar className="h-10 w-10 shrink-0 border border-[#EFF1F3]">
            {author.avatarUrl ? (
              <AvatarImage src={author.avatarUrl} alt={author.displayName} />
            ) : null}
            <AvatarFallback className="bg-[#F2F4F7] text-xs font-semibold text-[#0F1419]">
              {getAvatarFallback(author.displayName)}
            </AvatarFallback>
          </Avatar>
        )}

        {/* 右侧主体：作者元信息 + 正文 + 自适应媒体 + 互动行 */}
        <div className="min-w-0 flex-1">
          {/* 顶行：昵称 + 极简状态小标签 + 右侧更多菜单 */}
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-[15px] font-bold leading-snug text-[#0F1419]">
                  {author.displayName}
                </span>
                {card.is_pinned && (
                  <span className="inline-flex items-center rounded bg-[#F2F4F7] px-1.5 py-0.5 text-[11px] font-medium leading-none text-[#536471]">
                    置顶
                  </span>
                )}
                {card.is_featured && (
                  <span className="inline-flex items-center rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[11px] font-medium leading-none text-[#B45309]">
                    精选
                  </span>
                )}
              </div>

              {/* 元信息行：相对时间 · 空间名 */}
              <p className="mt-0.5 truncate text-[12.5px] leading-snug text-[#8B98A5]">
                {timeText && <span>{timeText}</span>}
                {timeText && author.spaceName && (
                  <span className="mx-1.5">·</span>
                )}
                {author.spaceName && <span>{author.spaceName}</span>}
              </p>
            </div>

            {/* 右侧更多菜单 */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  onClick={(e) => e.stopPropagation()}
                  aria-label="更多操作"
                  className="-mr-1.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#8B98A5] transition-colors hover:bg-[#F2F4F7] hover:text-[#0F1419] focus:outline-none"
                >
                  <MoreHorizontal className="h-[18px] w-[18px]" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                onClick={(e) => e.stopPropagation()}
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
                      onClick={() => onRequestDelete?.(card)}
                      className="text-[#F43F5E] focus:bg-[#FFF1F2] focus:text-[#F43F5E]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      删除
                    </DropdownMenuItem>
                    <DropdownMenuSeparator className="bg-[#EFF1F3]" />
                  </>
                )}
                <DropdownMenuItem onClick={() => void handleCopyShareLink()}>
                  <Link2 className="h-3.5 w-3.5" />
                  复制链接
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* 正文内容区 */}
          <div className="mt-2">
            {showTitle && (
              <h3 className="mb-1 text-[15.5px] font-semibold leading-snug text-[#0F1419]">
                {card.title}
              </h3>
            )}

            <p
              ref={bodyTextRef}
              className={cn(
                "whitespace-pre-wrap break-words text-[15px] leading-[1.68] text-[#0F1419]",
                !expanded && "line-clamp-5",
              )}
            >
              {displayBody}
            </p>

            {(isTruncated || expanded) && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded((prev) => !prev);
                }}
                className="mt-1 text-[13.5px] font-medium text-[#2563EB] hover:underline"
              >
                {expanded ? "收起" : "展开全文"}
              </button>
            )}

            {/* 蓝色 #话题 链接行 */}
            {card.tags && card.tags.length > 0 && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                {card.tags.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={(e) => handleTagClick(e, tag.id, tag.name)}
                    className="text-[14px] font-normal text-[#2563EB] transition-colors hover:text-[#1D4ED8] hover:underline"
                  >
                    #{tag.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 自适应真实媒体排版（0 图纯文本 / 1 图自然比例 / 2·4 图双列 / 3·5~9 图九宫格 / 视频播放器） */}
          <PostMediaGrid
            postId={postId}
            title={card.title}
            images={images}
            videoUrl={videoUrl}
            videoPoster={posterUrl}
            videoDuration={duration}
            coverBackgroundColor={
              card.post_type === 2 || card.cover_type === 2
                ? card.cover_background_color
                : null
            }
            coverText={card.summary || card.title}
          />

          {/* 底部均匀互动行：评论 · 点赞 · 分享 */}
          <div className="mt-3.5 flex items-center gap-8 text-[13px] text-[#536471] tabular-nums sm:gap-12">
            <button
              type="button"
              onClick={handleCommentClick}
              className="group inline-flex items-center gap-1.5 transition-colors hover:text-[#2563EB]"
            >
              <MessageCircle className="h-[16px] w-[16px] stroke-[1.8]" />
              <span>
                评论
                {commentCount !== undefined && commentCount > 0
                  ? ` ${formatCompactCount(commentCount)}`
                  : ""}
              </span>
            </button>

            <button
              type="button"
              onClick={handleLikeClick}
              disabled={isLiking}
              aria-label={isLiked ? "取消点赞" : "点赞"}
              className={cn(
                "inline-flex items-center gap-1.5 transition-colors",
                isLiked ? "text-[#F43F5E]" : "hover:text-[#F43F5E]",
              )}
            >
              <Heart
                className={cn(
                  "h-[16px] w-[16px] stroke-[1.8] transition-transform active:scale-125",
                  isLiked && "fill-[#F43F5E] text-[#F43F5E]",
                )}
              />
              <span className={cn(isLiked && "font-medium text-[#F43F5E]")}>
                点赞
                {card.display_like_count > 0
                  ? ` ${formatCompactCount(card.display_like_count)}`
                  : ""}
              </span>
            </button>

            <button
              type="button"
              onClick={(e) => void handleCopyShareLink(e)}
              className="inline-flex items-center gap-1.5 transition-colors hover:text-[#0F1419]"
            >
              <Share className="h-[15.5px] w-[15.5px] stroke-[1.8]" />
              <span>分享</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
