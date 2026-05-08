import type {
  CommentLocateResult,
  CommentPage,
  CommentSummaryResult,
  CommunityScene,
  CreateCommentInput,
  CreateCommentResult,
  DeleteCommentInput,
  DeleteCommentResult,
  GetCommentRepliesParams,
  GetCommentsParams,
  LikeCommentInput,
  LikeCommentResult,
  ReadAllRemindersResult,
  ReadRemindersResult,
  ReminderPage,
  StringID,
  UnreadCountResult,
} from "@/types";
import { generateUUID } from "@/lib/utils";
import { apiGet, apiPost } from "./http";

/** 分页查询帖子一级评论列表 */
export function getComments(params: GetCommentsParams): Promise<CommentPage> {
  return apiGet<CommentPage>("/api/v1/community/comments", {
    scene: params.scene ?? "discover",
    postId: params.postId,
    cursor: params.cursor,
    rankingContext: params.rankingContext,
  });
}

/** 发表一级评论或楼中楼回复（缺省自动生成 UUID v4 clientRequestId 保证幂等） */
export function createComment(
  input: CreateCommentInput,
): Promise<CreateCommentResult> {
  const scene = input.scene ?? "discover";
  const body: Record<string, unknown> = {
    postId: input.postId,
    content: input.content,
    clientRequestId: input.clientRequestId ?? generateUUID(),
  };
  if (input.parentId !== undefined) {
    body.parentId = input.parentId;
  }
  if (input.isAnonymous !== undefined) {
    body.isAnonymous = input.isAnonymous;
  }
  return apiPost<CreateCommentResult>("/api/v1/community/comments", body, {
    query: { scene },
  });
}

/** 查询评论楼中楼二级回复列表 */
export function getCommentReplies(
  params: GetCommentRepliesParams,
): Promise<CommentPage> {
  return apiGet<CommentPage>("/api/v1/community/comments/replies", {
    scene: params.scene ?? "discover",
    commentId: params.commentId,
    cursor: params.cursor,
    rankingContext: params.rankingContext,
    pageSize: params.pageSize,
  });
}

/** 评论点赞或取消点赞 */
export function likeComment(input: LikeCommentInput): Promise<LikeCommentResult> {
  return apiPost<LikeCommentResult>(
    "/api/v1/community/comments/like",
    {
      commentId: input.commentId,
      action: input.action,
    },
    { query: { scene: input.scene ?? "discover" } },
  );
}

/** 删除本人发表的评论（绕过频道评论关闭门禁） */
export function deleteComment(
  input: DeleteCommentInput,
): Promise<DeleteCommentResult> {
  return apiPost<DeleteCommentResult>(
    "/api/v1/community/comments/delete",
    { commentId: input.commentId },
    { query: { scene: input.scene ?? "discover" } },
  );
}

/** 评论精准定位（供互动消息跳转锚点高亮） */
export function locateComment(params: {
  scene?: CommunityScene;
  postId: StringID;
  commentId: StringID;
}): Promise<CommentLocateResult> {
  return apiGet<CommentLocateResult>("/api/v1/community/comments/locate", {
    scene: params.scene ?? "discover",
    postId: params.postId,
    commentId: params.commentId,
  });
}

/** 批量查询帖子评论数摘要（单次最多 50 个帖子 ID） */
export function getCommentSummary(
  postIds: StringID[],
  scene: CommunityScene = "discover",
): Promise<CommentSummaryResult> {
  return apiPost<CommentSummaryResult>(
    "/api/v1/community/comments/summary",
    { postIds },
    { query: { scene } },
  );
}

/** 分页查询互动消息提醒列表（用户级全局收件箱，不依赖当前浏览圈子） */
export function getInteractionReminders(
  params: { scene?: CommunityScene; cursor?: string } = {},
): Promise<ReminderPage> {
  return apiGet<ReminderPage>(
    "/api/v1/community/interaction-reminders",
    {
      scene: params.scene ?? "discover",
      cursor: params.cursor,
    },
    { spaceId: null },
  );
}

/** 查询互动提醒未读数（用户级全局收件箱，不依赖当前浏览圈子） */
export function getUnreadReminderCount(
  scene: CommunityScene = "discover",
): Promise<UnreadCountResult> {
  return apiGet<UnreadCountResult>(
    "/api/v1/community/interaction-reminders/unread-count",
    { scene },
    { spaceId: null },
  );
}

/** 标记一条或多条互动提醒为已读（用户级全局收件箱，不依赖当前浏览圈子） */
export function markRemindersRead(
  reminderIds: StringID[],
  scene: CommunityScene = "discover",
): Promise<ReadRemindersResult> {
  return apiPost<ReadRemindersResult>(
    "/api/v1/community/interaction-reminders/read",
    { reminderIds },
    { query: { scene }, spaceId: null },
  );
}

/** 一键标记全部互动提醒已读（用户级全局收件箱，不依赖当前浏览圈子） */
export function markAllRemindersRead(
  scene: CommunityScene = "discover",
): Promise<ReadAllRemindersResult> {
  return apiPost<ReadAllRemindersResult>(
    "/api/v1/community/interaction-reminders/read-all",
    {},
    { query: { scene }, spaceId: null },
  );
}
