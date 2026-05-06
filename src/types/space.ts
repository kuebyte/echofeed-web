import type { StringID } from "./common";

/** 空间可见性枚举 */
export type SpaceVisibility = "public" | "private";

/** 空间成员角色枚举 */
export type SpaceMemberRole = "owner" | "moderator" | "member";

/** 空间/圈子基础信息（对齐 account-service SpaceInfo） */
export interface SpaceInfo {
  space_id: StringID;
  name: string;
  slug: string;
  description: string;
  avatar_url: string;
  visibility: SpaceVisibility;
  status: number;
  created_at?: string;
  updated_at?: string;
}

/** 用户所属空间条目 */
export interface UserSpaceInfo extends SpaceInfo {
  member_role: SpaceMemberRole;
  joined_at?: string;
}

/** 空间分页列表响应 */
export interface SpaceListResult {
  items: SpaceInfo[];
  total: number;
  page: number;
  page_size: number;
}

/** 加入空间响应 */
export interface SpaceMembershipResult {
  user_id: StringID;
  space_id: StringID;
  member_role: SpaceMemberRole;
  joined_at?: string;
  already_joined?: boolean;
}

/** 空间列表查询参数 */
export interface ListSpacesParams {
  page?: number;
  page_size?: number;
  visibility?: SpaceVisibility;
  keyword?: string;
}

/** 创建空间入参 */
export interface CreateSpaceInput {
  name: string;
  slug: string;
  description?: string;
  avatar_url?: string;
  visibility?: SpaceVisibility;
}

/** 更新空间入参（部分更新） */
export interface UpdateSpaceInput {
  name?: string;
  description?: string;
  avatar_url?: string;
  visibility?: SpaceVisibility;
  status?: 0 | 1;
}
