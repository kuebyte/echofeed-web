import { useCallback, useEffect, useRef } from "react";
import type {
  CommunityScene,
  StringID,
  TrackEvent,
  TrackEventName,
  TrackEventProperties,
} from "@/types";
import { getCurrentAccessToken } from "./http";

const DEVICE_ID_STORAGE_KEY = "echofeed_device_id";
const FLUSH_INTERVAL_MS = 4000;
const MAX_BATCH_SIZE = 15;

let cachedDeviceId: string | null = null;
const eventQueue: TrackEvent[] = [];
const durationQueue: TrackEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let lifecycleBound = false;

/** 获取并持久化浏览器设备唯一标识（用于游客维度频控与去重） */
export function getDeviceId(): string {
  if (cachedDeviceId) {
    return cachedDeviceId;
  }
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing) {
      cachedDeviceId = existing;
      return existing;
    }
    const generated = `dev_web_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    cachedDeviceId = generated;
    return generated;
  } catch {
    cachedDeviceId = `dev_web_${Math.random().toString(36).slice(2, 12)}`;
    return cachedDeviceId;
  }
}

function postEvents(
  endpoint: string,
  events: TrackEvent[],
  keepalive = false,
): void {
  if (events.length === 0) {
    return;
  }
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const token = getCurrentAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  // 埋点上报采用 fire-and-forget，静默兜底绝不阻断业务交互
  void fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify({ events }),
    keepalive,
  }).catch(() => {});
}

/** 立即冲刷队列中的全部标准埋点与停留时长埋点 */
export function flushEvents(keepalive = false): void {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (eventQueue.length > 0) {
    const batch = eventQueue.splice(0, eventQueue.length);
    postEvents("/api/v1/events/batch", batch, keepalive);
  }
  if (durationQueue.length > 0) {
    const batch = durationQueue.splice(0, durationQueue.length);
    postEvents("/api/v1/events/duration/batch", batch, keepalive);
  }
}

function ensureLifecycleListeners(): void {
  if (lifecycleBound || typeof window === "undefined") {
    return;
  }
  lifecycleBound = true;
  window.addEventListener("pagehide", () => flushEvents(true));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushEvents(true);
    }
  });
}

function scheduleFlush(): void {
  if (flushTimer !== null) {
    return;
  }
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushEvents(false);
  }, FLUSH_INTERVAL_MS);
}

/** 写入一条社区标准埋点到批量队列 */
export function trackEvent(
  event: TrackEventName,
  properties?: TrackEventProperties,
  scene?: CommunityScene,
): void {
  ensureLifecycleListeners();
  const resolvedScene = scene ?? properties?.scene;
  eventQueue.push({
    event,
    scene: resolvedScene,
    device_id: getDeviceId(),
    timestamp: Math.floor(Date.now() / 1000),
    properties: {
      ...properties,
      ...(resolvedScene ? { scene: resolvedScene } : {}),
    },
  });
  if (eventQueue.length >= MAX_BATCH_SIZE) {
    flushEvents(false);
  } else {
    scheduleFlush();
  }
}

/** 上报首页/频道页浏览（post_id 固定传 "0"） */
export function trackPageView(
  scene: CommunityScene = "discover",
  sessionId?: string,
): void {
  trackEvent(
    "community_page_view",
    {
      scene,
      post_id: "0",
      ...(sessionId ? { session_id: sessionId } : {}),
    },
    scene,
  );
}

/** 上报 Feed 卡片曝光（驱动多曝未点降权） */
export function trackPostExposure(
  postId: StringID,
  scene: CommunityScene = "discover",
  sessionId?: string,
): void {
  trackEvent(
    "community_post_exposure",
    {
      scene,
      post_id: postId,
      ...(sessionId ? { session_id: sessionId } : {}),
    },
    scene,
  );
}

/** 上报 Feed 卡片点击（驱动已读沉底） */
export function trackPostClick(
  postId: StringID,
  scene: CommunityScene = "discover",
  sessionId?: string,
): void {
  trackEvent(
    "community_post_click",
    {
      scene,
      post_id: postId,
      ...(sessionId ? { session_id: sessionId } : {}),
    },
    scene,
  );
}

/** 上报帖子有效阅读 */
export function trackPostView(
  postId: StringID,
  scene: CommunityScene = "discover",
): void {
  trackEvent("community_post_view", { scene, post_id: postId }, scene);
}

/** 上报帖子完读或视频完播 */
export function trackPostFinishRead(
  postId: StringID,
  scene: CommunityScene = "discover",
): void {
  trackEvent("community_post_finish_read", { scene, post_id: postId }, scene);
}

/** 上报帖子点赞/取消点赞行为 */
export function trackPostLike(
  postId: StringID,
  action: "like" | "unlike",
  scene: CommunityScene = "discover",
): void {
  trackEvent(
    "community_post_like",
    { scene, post_id: postId, action },
    scene,
  );
}

/** 上报帖子停留时长并同步投递页面时长 Topic */
export function trackPostStay(
  postId: StringID,
  durationSec: number,
  scene: CommunityScene = "discover",
): void {
  const safeDuration = Math.max(0, Math.round(durationSec));
  if (safeDuration <= 0) {
    return;
  }
  trackEvent(
    "community_post_stay",
    { scene, post_id: postId, duration_sec: safeDuration },
    scene,
  );
  trackPageDuration({
    event: "community_post_stay",
    scene,
    properties: { scene, post_id: postId, duration_sec: safeDuration },
  });
}

/** 投递页面停留时长埋点至 POST /api/v1/events/duration/batch */
export function trackPageDuration(
  event: Omit<TrackEvent, "device_id" | "timestamp"> & {
    timestamp?: number;
  },
): void {
  ensureLifecycleListeners();
  durationQueue.push({
    ...event,
    device_id: getDeviceId(),
    timestamp: event.timestamp ?? Math.floor(Date.now() / 1000),
  });
  if (durationQueue.length >= MAX_BATCH_SIZE) {
    flushEvents(false);
  } else {
    scheduleFlush();
  }
}

export interface UseExposureTrackerOptions {
  postId: StringID;
  scene?: CommunityScene;
  sessionId?: string;
  enabled?: boolean;
  /** 连续可见达标毫秒数，默认 1000ms */
  thresholdMs?: number;
  /** 视口交叉比例阈值，默认 0.5 */
  intersectionRatio?: number;
}

/** Feed 卡片曝光追踪 Hook：元素在视口可见面积 ≥50% 且连续停留 ≥1s 自动上报一次曝光 */
export function useExposureTracker({
  postId,
  scene = "discover",
  sessionId,
  enabled = true,
  thresholdMs = 1000,
  intersectionRatio = 0.5,
}: UseExposureTrackerOptions): (node: HTMLElement | null) => void {
  const exposedKeyRef = useRef<string | null>(null);
  const observerRef = useRef<IntersectionObserver | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nodeRef = useRef<HTMLElement | null>(null);

  const dedupeKey = `${scene}:${sessionId ?? ""}:${postId}`;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const disconnect = useCallback(() => {
    clearTimer();
    observerRef.current?.disconnect();
    observerRef.current = null;
  }, [clearTimer]);

  const observeNode = useCallback(
    (node: HTMLElement | null) => {
      disconnect();
      nodeRef.current = node;
      if (
        !node ||
        !enabled ||
        exposedKeyRef.current === dedupeKey ||
        typeof IntersectionObserver === "undefined"
      ) {
        return;
      }

      const observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) {
            return;
          }
          if (entry.isIntersecting && entry.intersectionRatio >= intersectionRatio) {
            if (timerRef.current === null && exposedKeyRef.current !== dedupeKey) {
              timerRef.current = setTimeout(() => {
                timerRef.current = null;
                if (exposedKeyRef.current === dedupeKey) {
                  return;
                }
                exposedKeyRef.current = dedupeKey;
                trackPostExposure(postId, scene, sessionId);
                observer.disconnect();
              }, thresholdMs);
            }
          } else {
            clearTimer();
          }
        },
        { threshold: [intersectionRatio] },
      );

      observer.observe(node);
      observerRef.current = observer;
    },
    [clearTimer, dedupeKey, disconnect, enabled, intersectionRatio, postId, scene, sessionId, thresholdMs],
  );

  useEffect(() => {
    if (nodeRef.current) {
      observeNode(nodeRef.current);
    }
    return () => {
      disconnect();
    };
  }, [disconnect, observeNode]);

  return observeNode;
}
