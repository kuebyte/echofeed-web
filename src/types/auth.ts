import type { StringID } from "./common";

/** 用户角色枚举 */
export type UserRole = "user" | "creator" | "admin";

/** 用户完整资料（对齐 account-service UserInfo） */
export interface UserInfo {
  user_id: StringID;
  username: string;
  email?: string | null;
  nickname: string;
  avatar_url: string;
  bio: string;
  role: UserRole;
  status: number;
  primary_space_id: StringID;
  created_at?: string;
  updated_at?: string;
}

/** 注册、登录、刷新令牌的统一返回体 */
export interface AuthResult {
  user: UserInfo;
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
}

/** GET /api/v1/user/verifyToken 校验结果 */
export interface VerifyTokenResult {
  user_id: StringID;
  username: string;
  nickname: string;
  avatar_url: string;
  role: UserRole;
  primary_space_id: StringID;
}

/** 注册请求参数 */
export interface RegisterInput {
  username: string;
  password: string;
  email?: string;
  nickname?: string;
}

/** 登录请求参数（支持 account / username / email 三选一） */
export interface LoginInput {
  account?: string;
  username?: string;
  email?: string;
  password: string;
}

/** 刷新令牌请求参数 */
export interface RefreshTokenInput {
  refresh_token: string;
}

/** 退出登录可选请求参数 */
export interface LogoutInput {
  refresh_token?: string;
}

/** 更新当前用户资料请求参数（部分更新） */
export interface UpdateProfileInput {
  nickname?: string;
  avatar_url?: string;
  bio?: string;
}
