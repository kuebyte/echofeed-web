import type { CommunityScene, PublishMode, StringID } from "./common";

/** 帖子关联标签 */
export interface PostTag {
  id: StringID;
  name: string;
  category_id: StringID;
}

/** 匿名/公开作者展示投影 */
export interface PostAuthor {
  displayName: string;
  avatar: string;
  isSelf: boolean;
}

/** Feed 卡片标准视图（对齐 community-gateway domain.FeedCard 与 featuredCardFormatter） */
export interface FeedCard {
  id: StringID;
  post_id: StringID;
  post_type: number;
  title: string;
  cover_type: number;
  cover_image_url: string | null;
  cover_ratio: number;
  cover_template_id: string | null;
  cover_background_color: string | null;
  summary: string;
  content: string;
  content_source: number;
  target_audience?: number[];
  source_space_id: StringID;
  source_space_name: string;
  source_space?: string;
  space_name?: string;
  source_name?: string;
  source_author?: string;
  source_author_name?: string;
  source_avatar?: string;
  source_author_avatar?: string;
  display_like_count: number;
  is_liked?: boolean | null;
  is_pinned: boolean;
  is_featured: boolean;
  pin_type?: string;
  pin_expire_at?: number;
  comments_enabled?: boolean | null;
  status: number;
  tags: PostTag[];
  images?: string[];
  video_url?: string;
  video_duration?: number;
  detail_url?: string;
  anonymousEnabled?: boolean;
  isSelf?: boolean;
  author?: PostAuthor | null;
  canDelete?: boolean;
  canReply?: boolean;
  canPin?: boolean;
  created_at: string;
  published_at_display: string;
}

/** Feed 调试打分明细 */
export interface ScoreDebugItem {
  post_id: StringID;
  final: number;
  base: number;
  pin_bonus: number;
  recent_bonus: number;
  no_click_penalty: number;
  read_penalty: number;
  quality_recall: number;
  publish_time: number;
  pin_expire_at: number;
  valid_view: number;
  real_like_count: number;
  finish_read_count: number;
  exposure_count: number;
  uv: number;
  content_source: number;
}

/** GET /api/v1/community/feed 查询参数 */
export interface GetFeedParams {
  scene?: CommunityScene;
  session_id?: string;
  page_index?: number;
  page_size?: number;
  debug?: boolean;
}

/** GET /api/v1/community/feed 返回结构 */
export interface FeedResponse {
  list: FeedCard[];
  has_more: boolean;
  session_id: string;
  debug_info?: ScoreDebugItem[];
}

/** GET /api/v1/community/posts 批量查帖返回结构 */
export interface BatchGetPostsResult {
  posts: FeedCard[];
  status?: number;
}

/** 帖子媒体项（对齐 community-post model.MediaItem：1=图片，2=视频，3=其他） */
export interface MediaItem {
  url: string;
  type: number;
  duration?: number;
  cover_url?: string;
  width?: number;
  height?: number;
  file_size?: number;
  format?: string;
}

/** 帖子统计摘要 */
export interface PostStatsVO {
  post_id: StringID;
  valid_view_count: number;
  finish_read_count: number;
  real_like_count: number;
}

/** 单帖完整详情（对齐 community-post PostDetailVO，支持实名与匿名白名单） */
export interface PostDetailVO {
  id: StringID;
  post_id: StringID;
  title: string;
  cover_type: number;
  cover_image_url: string;
  cover_thumbnail: string;
  cover_ratio: number;
  cover_template_id: string;
  cover_background_color: string;
  cover_text: string;
  summary: string;
  content: string;
  content_source: number;
  target_audience: number[];
  source_space?: string;
  source_space_id?: StringID;
  source_space_name?: string;
  source_author?: string;
  source_author_user_id?: StringID | null;
  source_author_name?: string;
  source_author_avatar?: string;
  base_like_count: number;
  real_like_count: number;
  display_like_count: number;
  status: number;
  shelf_status: number;
  unpublish_reason: string;
  is_deleted: boolean;
  is_pinned: boolean;
  is_featured: boolean;
  pin_type?: string;
  pinned_at: number | null;
  pinned_expire_at: number | null;
  tags: PostTag[];
  media: MediaItem[];
  post_type: number;
  video_url: string;
  video_vid: string;
  cover_url: string;
  template_group_id: StringID;
  template_item_id: StringID;
  comments_enabled: boolean;
  stats?: PostStatsVO | null;
  is_liked: boolean;
  anonymousEnabled: boolean;
  anonymous_eligible?: boolean;
  author?: PostAuthor | null;
  isSelf: boolean;
  created_at: number;
  updated_at: number;
  published_at: number | null;
  scheduledAt?: number;
  scheduleFailureCode?: string;
  scheduleFailureReason?: string;
  scheduleAttempt?: number;
}

/** C 端发布新帖请求体（POST /api/v1/community/posts） */
export interface CreatePostRequest {
  title: string;
  summary?: string;
  content: string;
  post_type?: 1 | 2 | 3;
  cover_type?: 1 | 2 | 3;
  cover_image_url?: string;
  cover_thumbnail?: string;
  cover_ratio?: 1 | 2;
  cover_template_id?: string;
  cover_background_color?: string;
  cover_text?: string;
  cover_url?: string;
  image_urls?: string[];
  media?: MediaItem[];
  video_url?: string;
  video_duration?: number;
  tag_ids?: StringID[];
  target_audience?: number[];
  comments_enabled?: boolean;
  anonymous_enabled?: boolean;
  space_id?: StringID;
  template_group_id?: StringID;
  template_item_id?: StringID;
  publish_mode?: PublishMode;
  scheduled_at?: number;
}

/** C 端发布新帖响应体 */
export interface CreatePostResult {
  id: StringID;
  post_id: StringID;
  created: boolean;
}

/** C 端编辑自有帖子请求体（PUT /api/v1/community/posts/:id） */
export interface UpdatePostRequest {
  title?: string;
  summary?: string;
  content?: string;
  post_type?: 1 | 2 | 3;
  cover_type?: 1 | 2 | 3;
  cover_image_url?: string;
  cover_thumbnail?: string;
  cover_ratio?: 1 | 2;
  cover_template_id?: string;
  cover_background_color?: string;
  cover_text?: string;
  cover_url?: string;
  image_urls?: string[];
  media?: MediaItem[];
  video_url?: string;
  tag_ids?: StringID[];
  target_audience?: number[];
  comments_enabled?: boolean;
  anonymous_enabled?: boolean;
  publish_mode?: PublishMode;
  scheduled_at?: number;
}

/** 点赞或取消点赞请求体 */
export interface ToggleLikeRequest {
  post_id: StringID;
  action: "like" | "unlike";
  user_id?: StringID;
  scene?: CommunityScene;
}

/** 点赞或取消点赞响应体（discover 返回数字计数，featured 返回格式化计数字符串） */
export interface ToggleLikeResult {
  success: boolean;
  is_liked: boolean;
  changed: boolean;
  display_like_count: number | string;
  status: number;
}

/** 社区入口开关与新内容红点状态 */
export interface EntryConfig {
  show_entry: boolean;
  show_new_tag: boolean;
  entry_title: string;
  new_tag_expires_at: number;
}

/** 社区顶层标签项 */
export interface TagNameItem {
  id: StringID;
  name: string;
}

/** 标签列表响应体 */
export interface TagNamesResult {
  names: TagNameItem[];
}

/** 发帖模板项 */
export interface TemplateItemVO {
  id: StringID;
  image_url: string;
  sort_order: number;
}

/** 发帖模板组 */
export interface TemplateGroupVO {
  id: StringID;
  name: string;
  usage_count: number;
  target_audience: number;
  status: number;
  created_by: StringID;
  updated_by: StringID;
  items: TemplateItemVO[];
  created_at: number;
  updated_at: number;
}

/** 发帖模板组列表响应体 */
export interface TemplateGroupsResult {
  list: TemplateGroupVO[];
}

/** 当日频道累计浏览时长与准入放行态 */
export interface BrowseDurationResult {
  scene: string;
  accumulated_seconds: number;
  threshold_seconds: number;
  allowed: boolean;
  last_updated_at: number;
}

/** 提交社区投稿线索入参（自动组装 multipart/form-data） */
export interface SubmitClueInput {
  description: string;
  content_source: 1 | 2;
  anonymousEnabled?: boolean;
  intent_tags?: StringID[];
  contact_type?: 1 | 2;
  contact_value?: string;
  /** 已通过 MinIO 预签名直传的 URL 列表（business_type=community_clue） */
  imageUrls?: string[];
  /** 直接随表单上传的图片文件（仅支持 JPEG/PNG，最多 9 张） */
  files?: File[];
}

/** 提交社区投稿线索响应体 */
export interface SubmitClueResult {
  clue_id: StringID;
  submitted_at: number | string;
  anonymousEnabled: boolean;
}
