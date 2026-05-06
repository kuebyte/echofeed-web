/** 64 位整数 ID 的十进制字符串表示（全链路严禁转换为 JS Number 防止精度丢失） */
export type StringID = string;

/** 社区双频道场景标识 */
export type CommunityScene = "discover" | "featured";

/** 帖子内容形态（1=图文，2=纯文字，3=视频） */
export type PostType = 1 | 2 | 3;

/** 帖子封面类型（1=图文封面，2=纯文字模板卡，3=视频封面） */
export type CoverType = 1 | 2 | 3;

/** 帖子封面比例（1=4:3，2=3:4） */
export type CoverRatio = 1 | 2;

/** 帖子发布模式 */
export type PublishMode = "immediate" | "draft" | "scheduled";

/** 目标受众频道枚举（1=discover，2=featured，3=双频道通用） */
export type TargetAudience = 1 | 2 | 3;

/** 后端统一响应信封（兼容 account-service、community-gateway、community-post、event-collector） */
export interface ApiEnvelope<T = unknown> {
  status?: number;
  code: number;
  message: string;
  reason?: string | null;
  server_time?: number;
  serverTime?: number;
  response_time?: number;
  request_id?: string;
  requestId?: string;
  retryAfterMs?: number;
  detail?: unknown;
  data: T;
}

/** 通用布尔成功响应 */
export interface MutationSuccessResult {
  success: boolean;
}
