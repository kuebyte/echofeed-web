import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { SpaceInfo, StringID } from "@/types";
import { configureHttpBridge } from "@/api/http";
import { isValidStringID } from "@/lib/utils";

export interface SpaceState {
  /** 当前激活空间 ID（随所有业务请求透传 X-Space-Id 请求头） */
  currentSpaceId: StringID | null;
  /** 已加载的公开/可见空间列表缓存 */
  spaces: SpaceInfo[];
  /** 当前会话已知已加入的空间 ID 集合 */
  joinedSpaceIds: StringID[];
  setCurrentSpaceId: (spaceId: StringID | null) => void;
  setSpaces: (spaces: SpaceInfo[]) => void;
  markSpaceJoined: (spaceId: StringID) => void;
  markSpaceLeft: (spaceId: StringID) => void;
  /** 同步账号主空间；force=true 时（如刚登录/注册）强制对齐至主空间，避免残留游客默认空间 */
  syncDefaultSpace: (primarySpaceId?: StringID | null, force?: boolean) => void;
  /** 退出登录时重置激活空间与已加入列表缓存 */
  resetSpaceSelection: () => void;
  getCurrentSpace: () => SpaceInfo | undefined;
}

export const useSpaceStore = create<SpaceState>()(
  persist(
    (set, get) => ({
      currentSpaceId: null,
      spaces: [],
      joinedSpaceIds: [],

      setCurrentSpaceId: (spaceId) => {
        set({
          currentSpaceId: spaceId && isValidStringID(spaceId) ? spaceId : null,
        });
      },

      setSpaces: (spaces) => {
        const current = get().currentSpaceId;
        const nextCurrent =
          current && isValidStringID(current)
            ? current
            : (spaces[0]?.space_id ?? null);
        set({ spaces, currentSpaceId: nextCurrent });
      },

      markSpaceJoined: (spaceId) => {
        if (!isValidStringID(spaceId)) {
          return;
        }
        const prev = get().joinedSpaceIds;
        if (!prev.includes(spaceId)) {
          set({ joinedSpaceIds: [...prev, spaceId] });
        }
      },

      markSpaceLeft: (spaceId) => {
        set((state) => ({
          joinedSpaceIds: state.joinedSpaceIds.filter((id) => id !== spaceId),
        }));
      },

      syncDefaultSpace: (primarySpaceId, force = false) => {
        if (!isValidStringID(primarySpaceId)) {
          return;
        }
        set((state) => ({
          currentSpaceId: force
            ? primarySpaceId
            : (state.currentSpaceId ?? primarySpaceId),
          joinedSpaceIds: state.joinedSpaceIds.includes(primarySpaceId)
            ? state.joinedSpaceIds
            : [...state.joinedSpaceIds, primarySpaceId],
        }));
      },

      resetSpaceSelection: () => {
        set((state) => ({
          currentSpaceId: state.spaces[0]?.space_id ?? null,
          joinedSpaceIds: [],
        }));
      },

      getCurrentSpace: () => {
        const { currentSpaceId, spaces } = get();
        if (!currentSpaceId) {
          return spaces[0];
        }
        return spaces.find((s) => s.space_id === currentSpaceId) ?? spaces[0];
      },
    }),
    {
      name: "echofeed_space_v1",
      partialize: (state) => ({
        currentSpaceId: state.currentSpaceId,
        joinedSpaceIds: state.joinedSpaceIds,
      }),
    },
  ),
);

// 将当前空间 ID 桥接至 HTTP 客户端，自动注入 X-Space-Id 请求头
configureHttpBridge({
  getSpaceId: () => useSpaceStore.getState().currentSpaceId,
});
