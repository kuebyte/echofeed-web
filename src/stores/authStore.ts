import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AuthResult, UserInfo } from "@/types";
import { configureHttpBridge } from "@/api/http";
import { getMe, logout as apiLogout, verifyToken } from "@/api/auth";
import { useSpaceStore } from "./spaceStore";

export type AuthModalTab = "login" | "register";

export interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: UserInfo | null;
  isAuthenticated: boolean;
  /** 应用启动时 verifyToken 校准是否完成 */
  hydrated: boolean;
  authModalOpen: boolean;
  authModalTab: AuthModalTab;
  authModalReason: string | null;

  setAuth: (result: AuthResult) => void;
  setUser: (user: UserInfo) => void;
  clearAuth: () => void;
  hydrateSession: () => Promise<void>;
  logout: () => Promise<void>;
  openAuthModal: (options?: { tab?: AuthModalTab; reason?: string }) => void;
  closeAuthModal: () => void;
  /** 游客触发写操作时的统一守卫：已登录返回 true，否则唤起登录弹窗返回 false */
  requireAuth: (reason?: string) => boolean;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      isAuthenticated: false,
      hydrated: false,
      authModalOpen: false,
      authModalTab: "login",
      authModalReason: null,

      setAuth: (result) => {
        set({
          accessToken: result.access_token,
          refreshToken: result.refresh_token,
          user: result.user,
          isAuthenticated: true,
          hydrated: true,
          authModalOpen: false,
          authModalReason: null,
        });
        // 登录或注册后强制对齐至当前账号主空间，避免沿用游客态或上一账号的空间上下文
        useSpaceStore
          .getState()
          .syncDefaultSpace(result.user.primary_space_id, true);
      },

      setUser: (user) => {
        set({ user });
        useSpaceStore.getState().syncDefaultSpace(user.primary_space_id);
      },

      clearAuth: () => {
        set({
          accessToken: null,
          refreshToken: null,
          user: null,
          isAuthenticated: false,
          hydrated: true,
        });
        useSpaceStore.getState().resetSpaceSelection();
      },

      hydrateSession: async () => {
        const { accessToken, refreshToken } = get();
        if (!accessToken && !refreshToken) {
          set({ hydrated: true, isAuthenticated: false });
          return;
        }
        try {
          const verified = await verifyToken();
          // 同步最新完整资料，若 /users/me 暂不可用则先用 verifyToken 摘要兜底
          try {
            const fullProfile = await getMe();
            set({
              user: fullProfile,
              isAuthenticated: true,
              hydrated: true,
            });
            useSpaceStore
              .getState()
              .syncDefaultSpace(fullProfile.primary_space_id);
          } catch {
            const prev = get().user;
            const merged: UserInfo = {
              user_id: verified.user_id,
              username: verified.username,
              nickname: verified.nickname,
              avatar_url: verified.avatar_url,
              role: verified.role,
              primary_space_id: verified.primary_space_id,
              bio: prev?.bio ?? "",
              email: prev?.email,
              status: prev?.status ?? 1,
              created_at: prev?.created_at,
              updated_at: prev?.updated_at,
            };
            set({
              user: merged,
              isAuthenticated: true,
              hydrated: true,
            });
            useSpaceStore
              .getState()
              .syncDefaultSpace(verified.primary_space_id);
          }
        } catch {
          get().clearAuth();
        }
      },

      logout: async () => {
        const { accessToken, refreshToken } = get();
        try {
          if (accessToken) {
            await apiLogout(refreshToken ?? undefined);
          }
        } catch {
          // 退出接口异常时仍清理本地凭证，保证前端登出体验可靠
        } finally {
          get().clearAuth();
        }
      },

      openAuthModal: (options) => {
        set({
          authModalOpen: true,
          authModalTab: options?.tab ?? "login",
          authModalReason: options?.reason ?? null,
        });
      },

      closeAuthModal: () => {
        set({ authModalOpen: false, authModalReason: null });
      },

      requireAuth: (reason) => {
        if (get().isAuthenticated) {
          return true;
        }
        get().openAuthModal({ tab: "login", reason });
        return false;
      },
    }),
    {
      name: "echofeed_auth_v1",
      partialize: (state) => ({
        accessToken: state.accessToken,
        refreshToken: state.refreshToken,
        user: state.user,
        isAuthenticated: Boolean(state.accessToken && state.user),
      }),
    },
  ),
);

// 将鉴权令牌与 401 刷新回调桥接至 HTTP 客户端
configureHttpBridge({
  getAccessToken: () => useAuthStore.getState().accessToken,
  getRefreshToken: () => useAuthStore.getState().refreshToken,
  onTokensRefreshed: (result) => useAuthStore.getState().setAuth(result),
  onAuthFailed: () => useAuthStore.getState().clearAuth(),
});
