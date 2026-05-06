import { QueryClient } from "@tanstack/react-query";
import type { CommunityScene, StringID } from "@/types";

/** 全局 TanStack Query 客户端实例 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      gcTime: 5 * 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

/** 统一 QueryKey 工厂，供各页面组件与缓存失效共享 */
export const queryKeys = {
  me: ["auth", "me"] as const,
  spaces: (params?: { keyword?: string; page?: number; page_size?: number; visibility?: string }) =>
    ["spaces", "list", params ?? {}] as const,
  spaceDetail: (id: StringID) => ["spaces", "detail", id] as const,
  entry: (spaceId?: StringID | null) => ["community", "entry", spaceId ?? ""] as const,
  tags: (targetAudience: number) => ["community", "tags", targetAudience] as const,
  templateGroups: (targetAudience: number) => ["community", "template-groups", targetAudience] as const,
  feed: (scene: CommunityScene, sessionId: string, spaceId?: StringID | null) =>
    ["community", "feed", scene, sessionId, spaceId ?? ""] as const,
  postDetail: (postId: StringID) => ["community", "post", postId] as const,
  browseDuration: (scene: CommunityScene) => ["community", "browse-duration", scene] as const,
  comments: (scene: CommunityScene, postId: StringID) =>
    ["community", "comments", scene, postId] as const,
  commentReplies: (scene: CommunityScene, commentId: StringID) =>
    ["community", "comment-replies", scene, commentId] as const,
  commentLocate: (scene: CommunityScene, postId: StringID, commentId: StringID) =>
    ["community", "comment-locate", scene, postId, commentId] as const,
  commentSummary: (scene: CommunityScene, postIds: StringID[]) =>
    ["community", "comment-summary", scene, postIds.join(",")] as const,
  reminders: (scene: CommunityScene) => ["community", "reminders", scene] as const,
  unreadCount: (scene: CommunityScene) => ["community", "unread-count", scene] as const,
  contributionRank: (month?: string, spaceId?: StringID | null) =>
    ["community", "contribution-rank", month ?? "current", spaceId ?? ""] as const,
  spaceRankDetail: (spaceId: StringID, month?: string) =>
    ["community", "contribution-rank", "space-detail", spaceId, month ?? "current"] as const,
  rankFeaturedPosts: (spaceId: StringID, month?: string) =>
    ["community", "contribution-rank", "featured-posts", spaceId, month ?? "current"] as const,
  rankRules: ["community", "contribution-rank", "rules"] as const,
};
