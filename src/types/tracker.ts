import type { CommunityScene, StringID } from "./common";

/** 社区反馈闭环标准埋点事件名 */
export type TrackEventName =
  | "community_page_view"
  | "community_post_exposure"
  | "community_post_click"
  | "community_post_view"
  | "community_post_finish_read"
  | "community_post_like"
  | "community_post_stay"
  | (string & {});

/** 埋点事件扩展属性 */
export interface TrackEventProperties {
  scene?: CommunityScene;
  post_id?: StringID;
  session_id?: string;
  duration_sec?: number;
  action?: "like" | "unlike";
  [key: string]: unknown;
}

/** 单条埋点事件结构（对齐 event-collector TrackEvent） */
export interface TrackEvent {
  event: TrackEventName;
  type?: string;
  scene?: CommunityScene;
  user_id?: StringID;
  device_id?: string;
  timestamp?: number;
  properties?: TrackEventProperties;
}
