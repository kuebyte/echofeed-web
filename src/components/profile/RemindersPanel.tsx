import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BellOff,
  ChevronRight,
  Heart,
  Loader2,
  MessageCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  ApiError,
  batchGetPosts,
  getInteractionReminders,
  markAllRemindersRead,
  markRemindersRead,
} from "@/api";
import type {
  CommunityScene,
  FeedCard,
  InteractionReminder,
  StringID,
} from "@/types";
import { queryClient, queryKeys } from "@/lib/queryClient";
import {
  cn,
  formatRelativeTime,
  getAvatarFallback,
  isValidStringID,
} from "@/lib/utils";
import { useAuthStore } from "@/stores";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Skeleton,
} from "@/components/ui";

type ReminderFilterKey = "all" | "reply" | "like";

const FILTER_PILLS: Array<{ key: ReminderFilterKey; label: string }> = [
  { key: "all", label: "全部" },
  { key: "reply", label: "回复与评论" },
  { key: "like", label: "赞了你" },
];

/** 互动提醒目标评论的正常状态白名单（对齐后端 targetStatus=available 等正常态） */
const NORMAL_TARGET_STATUSES = new Set([
  "available",
  "visible",
  "normal",
  "active",
  "ok",
  "published",
]);

function isLikeReminder(type: string): boolean {
  return type.toLowerCase().includes("like");
}

function isReplyReminder(type: string): boolean {
  const lower = type.toLowerCase();
  return lower.includes("reply") || lower.includes("comment");
}

function getReminderActionText(type: string): string {
  const lower = type.toLowerCase();
  if (lower.includes("like")) {
    return lower.includes("post") ? "赞了你的动态" : "赞了你的评论";
  }
  if (lower.includes("reply")) {
    return "回复了你的评论";
  }
  if (lower.includes("comment")) {
    return "回复了你的动态";
  }
  return "与你产生了新互动";
}

/** 提取帖子真实可渲染媒体缩略图（排除纯文字动态及 text:// 等非 HTTP 协议占位符） */
function extractPostThumbnail(card?: FeedCard): string | null {
  if (!card || card.post_type === 2) {
    return null;
  }
  const candidates = [card.images?.[0], card.cover_image_url];
  for (const raw of candidates) {
    if (raw && /^https?:\/\//i.test(raw.trim())) {
      return raw;
    }
  }
  return null;
}

export interface RemindersPanelProps {
  /** 是否嵌入单栏 Tab 容器（为 true 时顶栏标题与「全部已读」由外层 Tab 栏统一承接） */
  embedded?: boolean;
  /** 外部触发全部已读时的自增版本号，用于同步本地乐观已读态 */
  readAllVersion?: number;
}

/** Screen 5 Tab 1：互动消息流（纯白主栏 + 1px #EFF1F3 分割线 + 黑底筛选胶囊 + 右侧帖子缩略图） */
export function RemindersPanel({
  embedded = false,
  readAllVersion = 0,
}: RemindersPanelProps) {
  const navigate = useNavigate();
  const { isAuthenticated, openAuthModal } = useAuthStore();

  const [filter, setFilter] = useState<ReminderFilterKey>("all");
  const [markingAll, setMarkingAll] = useState(false);
  const [localReadIds, setLocalReadIds] = useState<Record<StringID, true>>({});
  const [extraItems, setExtraItems] = useState<InteractionReminder[]>([]);
  const [extraNextCursor, setExtraNextCursor] = useState<string | null>(null);
  const [hasLoadedMore, setHasLoadedMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const remindersQuery = useQuery({
    queryKey: queryKeys.reminders("discover"),
    queryFn: () => getInteractionReminders({ scene: "discover" }),
    enabled: isAuthenticated,
    staleTime: 20 * 1000,
  });

  const mergedItems = useMemo(() => {
    const base = remindersQuery.data?.items ?? [];
    const combined =
      extraItems.length > 0
        ? [
            ...base,
            ...extraItems.filter((item) => !base.some((b) => b.id === item.id)),
          ]
        : base;

    return combined.map((item) =>
      localReadIds[item.id] ? { ...item, isRead: true } : item,
    );
  }, [extraItems, localReadIds, remindersQuery.data?.items]);

  // 外层触发「全部已读」时立即同步乐观已读态
  useEffect(() => {
    if (readAllVersion <= 0) {
      return;
    }
    setLocalReadIds((prev) => {
      const next = { ...prev };
      for (const item of remindersQuery.data?.items ?? []) {
        next[item.id] = true;
      }
      for (const item of extraItems) {
        next[item.id] = true;
      }
      return next;
    });
  }, [extraItems, readAllVersion, remindersQuery.data?.items]);

  // 批量查询提醒关联帖子的真实媒体缩略图（静默降级，不阻断消息渲染）
  const uniquePostIds = useMemo(() => {
    const ids = new Set<StringID>();
    for (const item of mergedItems) {
      if (isValidStringID(item.postId)) {
        ids.add(item.postId);
      }
      if (ids.size >= 30) {
        break;
      }
    }
    return Array.from(ids);
  }, [mergedItems]);

  const postThumbsQuery = useQuery({
    queryKey: ["community", "reminder-post-thumbs", uniquePostIds.join(",")],
    queryFn: async () => {
      try {
        const res = await batchGetPosts(uniquePostIds, "discover");
        return res.posts ?? [];
      } catch {
        return [] as FeedCard[];
      }
    },
    enabled: isAuthenticated && uniquePostIds.length > 0,
    staleTime: 2 * 60 * 1000,
    retry: false,
  });

  const postCardMap = useMemo(() => {
    const map = new Map<StringID, FeedCard>();
    for (const card of postThumbsQuery.data ?? []) {
      if (card.id) {
        map.set(card.id, card);
      }
      if (card.post_id) {
        map.set(card.post_id, card);
      }
    }
    return map;
  }, [postThumbsQuery.data]);

  const filteredItems = useMemo(() => {
    if (filter === "all") {
      return mergedItems;
    }
    if (filter === "like") {
      return mergedItems.filter((item) => isLikeReminder(item.type));
    }
    return mergedItems.filter((item) => isReplyReminder(item.type));
  }, [filter, mergedItems]);

  const unreadCount = useMemo(() => {
    const serverUnread = remindersQuery.data?.unreadCount ?? 0;
    const localMarkedCount = Object.keys(localReadIds).length;
    return Math.max(0, serverUnread - localMarkedCount);
  }, [localReadIds, remindersQuery.data?.unreadCount]);

  const nextCursor = hasLoadedMore
    ? extraNextCursor
    : (remindersQuery.data?.nextCursor ?? null);

  const handleMarkAllRead = async () => {
    if (!isAuthenticated || unreadCount === 0 || markingAll) {
      return;
    }
    setMarkingAll(true);
    try {
      await markAllRemindersRead("discover");
      const allMap: Record<StringID, true> = {};
      for (const item of mergedItems) {
        allMap[item.id] = true;
      }
      setLocalReadIds(allMap);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.reminders("discover"),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.unreadCount("discover"),
      });
      toast.success("已将全部互动消息标为已读");
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "操作失败，请稍后重试";
      toast.error(msg);
    } finally {
      setMarkingAll(false);
    }
  };

  /** 点击单条提醒或「查看评论」：标为已读并跳转到目标帖子评论锚点 */
  const handleOpenReminder = async (item: InteractionReminder) => {
    const scene: CommunityScene =
      item.scene === "featured" ? "featured" : "discover";

    if (!item.isRead) {
      setLocalReadIds((prev) => ({ ...prev, [item.id]: true }));
      try {
        await markRemindersRead([item.id], scene);
        void queryClient.invalidateQueries({
          queryKey: queryKeys.unreadCount("discover"),
        });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.reminders("discover"),
        });
      } catch {
        // 标记已读失败不阻断用户跳转查看目标评论
      }
    }

    const params = new URLSearchParams();
    if (item.targetCommentId && item.targetCommentId !== "0") {
      params.set("commentId", item.targetCommentId);
    }
    params.set("scene", scene);
    navigate(`/posts/${item.postId}?${params.toString()}`);
  };

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) {
      return;
    }
    setLoadingMore(true);
    try {
      const page = await getInteractionReminders({
        scene: "discover",
        cursor: nextCursor,
      });
      setExtraItems((prev) => [...prev, ...(page.items ?? [])]);
      setExtraNextCursor(page.nextCursor ?? null);
      setHasLoadedMore(true);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "加载更多消息失败",
      );
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section className="flex flex-col bg-white">
      {/* 独立使用时展示顶部标题与「全部已读」 */}
      {!embedded && (
        <div className="flex items-center justify-between border-b border-[#EFF1F3] px-5 py-4">
          <div className="flex items-center gap-2">
            <h2 className="text-[16px] font-bold text-[#0F1419]">
              互动消息
              {isAuthenticated && unreadCount > 0 ? ` (${unreadCount > 99 ? "99+" : unreadCount})` : ""}
            </h2>
          </div>

          {isAuthenticated && (
            <button
              type="button"
              disabled={markingAll || unreadCount === 0}
              onClick={() => void handleMarkAllRead()}
              className="text-[13px] font-medium text-[#2563EB] transition-colors hover:text-[#1D4ED8] disabled:cursor-not-allowed disabled:text-[#8B98A5]"
            >
              {markingAll ? "处理中..." : "全部已读"}
            </button>
          )}
        </div>
      )}

      {/* 筛选胶囊 Pills（全部 | 回复与评论 | 赞了你） */}
      {isAuthenticated && (
        <div className="flex flex-wrap items-center gap-2 px-5 pb-3 pt-4">
          {FILTER_PILLS.map((pill) => {
            const active = filter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => setFilter(pill.key)}
                className={cn(
                  "rounded-full border px-4 py-1.5 text-[13px] font-medium transition-colors",
                  active
                    ? "border-[#0F1419] bg-[#0F1419] text-white"
                    : "border-[#E5E7EB] bg-white text-[#536471] hover:border-[#CBD5E1] hover:text-[#0F1419]",
                )}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      )}

      {/* 通知列表主体 */}
      {!isAuthenticated ? (
        <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F7F8FA] text-[#536471]">
            <MessageCircle className="h-5 w-5" />
          </span>
          <h3 className="mt-4 text-[16px] font-semibold text-[#0F1419]">
            登录后查看互动消息
          </h3>
          <p className="mt-1.5 max-w-[280px] text-[13px] leading-relaxed text-[#536471]">
            收到新的评论回复或点赞提醒时，消息会汇聚在这里，点击即可直达对应评论。
          </p>
          <button
            type="button"
            onClick={() =>
              openAuthModal({ tab: "login", reason: "登录后查看互动消息提醒" })
            }
            className="mt-5 inline-flex h-10 items-center justify-center rounded-full bg-[#0F1419] px-6 text-[14px] font-semibold text-white transition-colors hover:bg-[#272C30]"
          >
            登录查看消息
          </button>
        </div>
      ) : remindersQuery.isLoading ? (
        <div className="divide-y divide-[#EFF1F3] px-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-start gap-3.5 py-5">
              <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2.5">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-4 w-4/5" />
                <Skeleton className="h-3.5 w-20" />
              </div>
              <Skeleton className="h-14 w-14 shrink-0 rounded-[10px]" />
            </div>
          ))}
        </div>
      ) : remindersQuery.isError ? (
        <div className="px-6 py-16 text-center">
          <p className="text-[15px] font-semibold text-[#0F1419]">
            拉取互动消息失败
          </p>
          <p className="mt-1 text-[13px] text-[#536471]">
            {remindersQuery.error instanceof ApiError
              ? remindersQuery.error.message
              : "请稍后重试"}
          </p>
          <button
            type="button"
            onClick={() => void remindersQuery.refetch()}
            className="mt-4 inline-flex h-9 items-center justify-center rounded-full border border-[#E5E7EB] px-5 text-[13px] font-medium text-[#0F1419] transition-colors hover:bg-[#F7F8FA]"
          >
            重试
          </button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
          <BellOff className="h-9 w-9 text-[#CBD5E1]" />
          <p className="mt-3 text-[15px] font-semibold text-[#0F1419]">
            {filter === "all" ? "暂时没有互动消息" : "该分类下暂无提醒"}
          </p>
          <p className="mt-1 text-[13px] text-[#8B98A5]">
            去广场发动态或参与讨论，有新回复和点赞会第一时间提醒你
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#EFF1F3]">
          {filteredItems.map((item) => {
            const likedType = isLikeReminder(item.type);
            const actorName = item.actor?.displayName || "社区成员";
            const actorFallback =
              item.actor?.avatarText || getAvatarFallback(actorName);
            const normalizedTargetStatus = (item.targetStatus ?? "")
              .trim()
              .toLowerCase();
            const isDeletedTarget =
              Boolean(normalizedTargetStatus) &&
              !NORMAL_TARGET_STATUSES.has(normalizedTargetStatus);

            const linkedPost = postCardMap.get(item.postId);
            const postThumb = extractPostThumbnail(linkedPost);

            return (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                onClick={() => void handleOpenReminder(item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    void handleOpenReminder(item);
                  }
                }}
                className="group cursor-pointer px-5 py-4 transition-colors hover:bg-[#F7F8FA]/70 focus:outline-none"
              >
                <div className="flex items-start gap-3">
                  {/* 左侧未读珊瑚小红点 + 真实圆形头像 */}
                  <div className="flex shrink-0 items-center gap-2.5 pt-0.5">
                    <span
                      className={cn(
                        "h-[7px] w-[7px] rounded-full transition-colors",
                        !item.isRead ? "bg-[#F43F5E]" : "bg-transparent",
                      )}
                      aria-hidden="true"
                    />
                    <Avatar className="h-10 w-10 border border-[#EFF1F3]">
                      {item.actor?.avatar ? (
                        <AvatarImage src={item.actor.avatar} alt={actorName} />
                      ) : null}
                      <AvatarFallback className="bg-[#F7F8FA] text-xs font-semibold text-[#0F1419]">
                        {actorFallback}
                      </AvatarFallback>
                    </Avatar>
                  </div>

                  {/* 中间：自然行为文案 + 内容摘要 + 查看评论链接 */}
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] leading-snug text-[#536471]">
                      <span className="font-semibold text-[#0F1419]">
                        {actorName}
                      </span>{" "}
                      <span>{getReminderActionText(item.type)}</span>
                      <span className="mx-1 text-[#CBD5E1]">·</span>
                      <span className="text-[13px] text-[#8B98A5]">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </p>

                    {/* 被回复/点赞内容摘要 */}
                    {item.targetExcerpt && (
                      <p className="mt-1.5 line-clamp-2 text-[14px] leading-relaxed text-[#0F1419]">
                        {item.targetExcerpt}
                      </p>
                    )}

                    {/* 父级原评轻引用 */}
                    {item.parentExcerpt &&
                      item.parentExcerpt !== item.targetExcerpt && (
                        <p className="mt-1.5 line-clamp-1 border-l-2 border-[#E5E7EB] pl-2.5 text-[12px] text-[#8B98A5]">
                          原评：{item.parentExcerpt}
                        </p>
                      )}

                    {/* 底部「查看评论 ›」与异常状态兜底 */}
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-0.5 text-[13px] font-medium text-[#2563EB] group-hover:underline">
                        查看评论
                        <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      </span>

                      {isDeletedTarget && (
                        <span className="text-[12px] text-[#8B98A5]">
                          原评论已不可见（{item.targetStatus}）
                        </span>
                      )}
                    </div>
                  </div>

                  {/* 右侧：帖子缩略图或赞了你珊瑚红心形 */}
                  {postThumb ? (
                    <img
                      src={postThumb}
                      alt={linkedPost?.title || "动态配图"}
                      className="h-14 w-14 shrink-0 rounded-[10px] border border-[#EFF1F3] object-cover"
                    />
                  ) : likedType ? (
                    <span className="mt-1.5 flex h-8 w-8 shrink-0 items-center justify-center">
                      <Heart className="h-[18px] w-[18px] fill-[#F43F5E] text-[#F43F5E]" />
                    </span>
                  ) : null}
                </div>
              </div>
            );
          })}

          {nextCursor && (
            <div className="py-5 text-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-5 text-[13px] font-medium text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419] disabled:opacity-50"
              >
                {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                加载更多消息
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
