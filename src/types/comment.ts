import type { CommunityScene, StringID } from "./common";

/** 评论作者视图（实名与匿名安全白名单兼容） */
export interface CommentAuthor {
  isSelf?: boolean;
  avatar?: string;
  userId?: StringID;
  displayName: string;
  avatarText?: string;
  spaceId?: StringID;
  spaceName?: string;
  avatarUrl?: string;
}

/** 被回复目标摘要 */
export interface CommentReplyTo {
  isAnonymous?: boolean;
  anonymousNo?: string;
  isSelf: boolean;
  avatar?: string;
  commentId: StringID;
  userId?: StringID;
  displayName: string;
}

/** 精选频道单帖评论机会状态 */
export interface CommentOpportunity {
  available: boolean;
  myCommentId: StringID;
}

/** 单条评论视图（所有 ID 经网关与后端统一字符串化） */
export interface CommentView {
  id: StringID;
  postId: StringID;
  parentId: StringID;
  rootId: StringID;
  level: number;
  scene: string;
  author: CommentAuthor;
  content: string;
  createdAt: number;
  publishedAt: number;
  likeCount: number;
  likedByMe: boolean;
  directReplyCount: number;
  replyCount: number;
  isPinned: boolean;
  isHot: boolean;
  isFeatured: boolean;
  canDelete: boolean;
  canReply: boolean;
  canPin: boolean;
  replyTo: CommentReplyTo | null;
  repliesPreview?: CommentPage;
  isMine: boolean;
  isAnonymous: boolean;
  anonymousNo?: string;
  status: string;
  visibility: string;
  canLike: boolean;
}

/** 评论列表头部汇总信息 */
export interface CommentPageSummary {
  publicCommentCount: number;
  publicRootCount: number;
  submitEnabled: boolean;
  commentsEnabled?: boolean;
  publicCount?: number;
  visibleCount?: number;
  opportunity?: CommentOpportunity;
}

/** 评论分页结构（兼容 discover 的 hasAfter/afterCursor 与 featured 的 hasMore/nextCursor） */
export interface CommentPage {
  scene: string;
  summary?: CommentPageSummary;
  rankingContext: string;
  items: CommentView[];
  hasBefore?: boolean;
  beforeCursor?: string | null;
  hasAfter?: boolean;
  afterCursor?: string | null;
  hasMore?: boolean;
  nextCursor?: string | null;
}

/** 查询一级评论列表入参 */
export interface GetCommentsParams {
  scene?: CommunityScene;
  postId: StringID;
  cursor?: string;
  rankingContext?: string;
}

/** 查询楼中楼二级回复入参 */
export interface GetCommentRepliesParams {
  scene?: CommunityScene;
  commentId: StringID;
  cursor?: string;
  rankingContext?: string;
  pageSize?: number;
}

/** 发表评论或回复入参 */
export interface CreateCommentInput {
  scene?: CommunityScene;
  postId: StringID;
  parentId?: StringID;
  content: string;
  /** 幂等请求号（UUID v4）；缺省时客户端自动生成 */
  clientRequestId?: string;
  isAnonymous?: boolean;
}

/** 发表评论返回体 */
export interface CreateCommentResult {
  commentId: StringID;
  postId: StringID;
  parentId: StringID;
  rootId: StringID;
  level: number;
  status: string;
  createdAt: number;
  publishedAt: number;
  scene: string;
  isAnonymous?: boolean;
  anonymousNo?: string;
  comment?: CommentView;
  opportunity?: CommentOpportunity;
}

/** 评论点赞入参 */
export interface LikeCommentInput {
  scene?: CommunityScene;
  commentId: StringID;
  action: "like" | "unlike";
}

/** 评论点赞返回体 */
export interface LikeCommentResult {
  scene: string;
  commentId: StringID;
  likedByMe: boolean;
  likeCount: number;
  rankingRefreshRequired: boolean;
}

/** 本人删评入参 */
export interface DeleteCommentInput {
  scene?: CommunityScene;
  commentId: StringID;
}

/** 本人删评返回体 */
export interface DeleteCommentResult {
  scene: string;
  commentId: StringID;
  status: string;
  removedPublicCount: number;
}

/** 评论定位窗口切片（discover 场景） */
export interface CommentLocateSegment {
  parentId: StringID;
  focusId: StringID;
  items: CommentView[];
  hasBefore: boolean;
  beforeCursor: string | null;
  hasAfter: boolean;
  afterCursor: string | null;
}

/** 评论定位结果（兼容 discover 分段窗口与 featured 前后邻居结构） */
export interface CommentLocateResult {
  scene?: string;
  targetStatus: string;
  targetCommentId?: StringID;
  rootCommentId?: StringID;
  rankingContext?: string;
  pathIds?: StringID[];
  segments?: CommentLocateSegment[];
  replyTo?: CommentReplyTo | null;
  before?: CommentView[];
  target?: CommentView | null;
  after?: CommentView[];
}

/** 单帖评论数摘要条目 */
export interface CommentSummaryItem {
  postId: StringID;
  status: string;
  publicCommentCount: number;
  publicRootCount: number;
  submitEnabled: boolean;
  commentsEnabled?: boolean;
  publicCount?: number;
  visibleCount?: number;
  opportunity?: CommentOpportunity;
}

/** 批量评论数摘要响应 */
export interface CommentSummaryResult {
  scene: string;
  items: CommentSummaryItem[];
}

/** 互动提醒触发者信息 */
export interface ReminderActor {
  avatar?: string;
  displayName: string;
  avatarText?: string;
}

/** 单条互动消息提醒 */
export interface InteractionReminder {
  id: StringID;
  scene: string;
  type: string;
  postId: StringID;
  rootCommentId: StringID;
  parentCommentId: StringID;
  targetCommentId: StringID;
  actor: ReminderActor;
  targetExcerpt: string;
  parentExcerpt: string;
  createdAt: number;
  isRead: boolean;
  targetStatus: string;
}

/** 互动消息分页列表 */
export interface ReminderPage {
  unreadCount: number;
  scene: string;
  items: InteractionReminder[];
  hasMore: boolean;
  nextCursor: string | null;
}

/** 互动提醒未读数响应 */
export interface UnreadCountResult {
  scene: string;
  unreadCount: number;
}

/** 批量/单条已读响应 */
export interface ReadRemindersResult {
  scene: string;
  changedCount: number;
  unreadCount: number;
}

/** 全部已读响应 */
export interface ReadAllRemindersResult {
  scene: string;
  changedCount: number;
  completedAt: number;
}
