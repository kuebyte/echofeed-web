import type {
  AuthResult,
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
  UserInfo,
  VerifyTokenResult,
} from "@/types";
import { apiGet, apiPost, apiPut } from "./http";

/** 注册新账号并自动加入默认空间 */
export function register(input: RegisterInput): Promise<AuthResult> {
  return apiPost<AuthResult>("/api/v1/auth/register", input, {
    withAuth: false,
    skipAuthRefresh: true,
  });
}

/** 用户名或邮箱登录 */
export function login(input: LoginInput): Promise<AuthResult> {
  return apiPost<AuthResult>("/api/v1/auth/login", input, {
    withAuth: false,
    skipAuthRefresh: true,
  });
}

/** 使用 Refresh Token 轮换新令牌对 */
export function refreshToken(refresh_token: string): Promise<AuthResult> {
  return apiPost<AuthResult>(
    "/api/v1/auth/refresh",
    { refresh_token },
    { withAuth: false, skipAuthRefresh: true },
  );
}

/** 退出登录并拉黑当前 Access Token（可选同步吊销 Refresh Token） */
export function logout(refresh_token?: string): Promise<null> {
  return apiPost<null>(
    "/api/v1/auth/logout",
    refresh_token ? { refresh_token } : {},
    { skipAuthRefresh: true },
  );
}

/** 实时校验 Access Token 有效性并拉取最新身份摘要 */
export function verifyToken(): Promise<VerifyTokenResult> {
  return apiGet<VerifyTokenResult>("/api/v1/user/verifyToken");
}

/** 获取当前登录用户完整资料 */
export function getMe(): Promise<UserInfo> {
  return apiGet<UserInfo>("/api/v1/users/me");
}

/** 部分更新当前用户昵称、头像与个人简介 */
export function updateMe(input: UpdateProfileInput): Promise<UserInfo> {
  return apiPut<UserInfo>("/api/v1/users/me", input);
}
