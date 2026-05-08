import type { ApiEnvelope, AuthResult, StringID } from "@/types";
import { isValidStringID } from "@/lib/utils";

/** 统一接口错误对象，透传 HTTP 状态码、业务码与机器可读 reason */
export class ApiError extends Error {
  readonly status: number;
  readonly code: number;
  readonly reason?: string;
  readonly requestId?: string;
  readonly raw?: unknown;

  constructor(options: {
    message: string;
    status: number;
    code: number;
    reason?: string;
    requestId?: string;
    raw?: unknown;
  }) {
    super(options.message);
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code;
    this.reason = options.reason;
    this.requestId = options.requestId;
    this.raw = options.raw;
  }

  /** 是否为未认证或凭证失效错误 */
  get isUnauthorized(): boolean {
    return (
      this.status === 401 ||
      this.code === 401 ||
      this.code === 101 ||
      this.reason === "unauthorized" ||
      this.reason === "unauthenticated"
    );
  }
}

/** HTTP 层与状态 Store 解耦的桥接接口 */
export interface HttpAuthBridge {
  getAccessToken: () => string | null;
  getRefreshToken: () => string | null;
  getSpaceId: () => StringID | null;
  onTokensRefreshed: (result: AuthResult) => void;
  onAuthFailed: () => void;
}

const defaultBridge: HttpAuthBridge = {
  getAccessToken: () => null,
  getRefreshToken: () => null,
  getSpaceId: () => null,
  onTokensRefreshed: () => {},
  onAuthFailed: () => {},
};

let authBridge: HttpAuthBridge = defaultBridge;

/** 注册鉴权与空间上下文桥接（由 authStore / spaceStore 初始化时注入） */
export function configureHttpBridge(partial: Partial<HttpAuthBridge>): void {
  authBridge = { ...authBridge, ...partial };
}

/** 获取当前有效 Access Token（供埋点与直传等辅助模块读取） */
export function getCurrentAccessToken(): string | null {
  return authBridge.getAccessToken();
}

export type QueryParamValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Array<string | number | boolean>;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE" | "PATCH";
  query?: Record<string, QueryParamValue>;
  body?: unknown;
  headers?: Record<string, string>;
  /** 为 false 时不注入 Authorization 头 */
  withAuth?: boolean;
  /** 为 true 时不自动触发 401 刷新重试（用于 refresh/login 等接口） */
  skipAuthRefresh?: boolean;
  /** 显式覆盖请求头 X-Space-Id；传 null 表示本次不携带 */
  spaceId?: StringID | null;
  signal?: AbortSignal;
}

/** 构造标准 URL 查询串（支持字符串数组重复键） */
export function buildQueryString(query?: Record<string, QueryParamValue>): string {
  if (!query) {
    return "";
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") {
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        params.append(key, String(item));
      }
    } else {
      params.append(key, String(value));
    }
  }
  const str = params.toString();
  return str ? `?${str}` : "";
}

/** 401 静默续期单飞 Promise，防止并发请求触发 Refresh Token 轮换冲突 */
let refreshInFlight: Promise<string | null> | null = null;

async function performSingleFlightRefresh(): Promise<string | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }
  const refreshToken = authBridge.getRefreshToken();
  if (!refreshToken) {
    return null;
  }

  refreshInFlight = (async () => {
    try {
      const response = await fetch("/api/v1/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      const json = (await safeParseJson(response)) as ApiEnvelope<AuthResult> | null;
      if (!response.ok || !json || json.code !== 0 || !json.data?.access_token) {
        authBridge.onAuthFailed();
        return null;
      }
      authBridge.onTokensRefreshed(json.data);
      return json.data.access_token;
    } catch {
      authBridge.onAuthFailed();
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function safeParseJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function isEnvelopeAuthFailure(status: number, envelope: ApiEnvelope | null): boolean {
  if (status === 401) {
    return true;
  }
  if (!envelope) {
    return false;
  }
  return (
    envelope.code === 401 ||
    envelope.code === 101 ||
    envelope.reason === "unauthorized" ||
    envelope.reason === "unauthenticated"
  );
}

/** 统一 HTTP 请求执行器：注入 Bearer/X-Space-Id、单飞续期 401 重放、统一解包 Envelope */
export async function request<T>(
  path: string,
  options: RequestOptions = {},
  hasRetried = false,
): Promise<T> {
  const {
    method = "GET",
    query,
    body,
    headers: customHeaders = {},
    withAuth = true,
    skipAuthRefresh = false,
    spaceId,
    signal,
  } = options;

  const url = `${path}${buildQueryString(query)}`;
  const headers = new Headers(customHeaders);

  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  if (body !== undefined && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const accessToken = withAuth ? authBridge.getAccessToken() : null;
  if (accessToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }

  const resolvedSpaceId =
    spaceId === undefined ? authBridge.getSpaceId() : spaceId;
  if (resolvedSpaceId && isValidStringID(resolvedSpaceId) && !headers.has("X-Space-Id")) {
    headers.set("X-Space-Id", resolvedSpaceId);
  }

  let fetchBody: BodyInit | undefined;
  if (body !== undefined) {
    fetchBody = isFormData
      ? (body as FormData)
      : typeof body === "string"
        ? body
        : JSON.stringify(body);
  }

  const response = await fetch(url, {
    method,
    headers,
    body: fetchBody,
    signal,
  });

  const payload = await safeParseJson(response);
  const envelope =
    payload && typeof payload === "object" && "code" in payload
      ? (payload as ApiEnvelope<T>)
      : null;

  // 检测到 401 且尚未重试过时，走单飞 Refresh Token 续期并重放原请求
  if (
    !hasRetried &&
    !skipAuthRefresh &&
    withAuth &&
    isEnvelopeAuthFailure(response.status, envelope)
  ) {
    const newAccessToken = await performSingleFlightRefresh();
    if (newAccessToken) {
      return request<T>(path, options, true);
    }
  }

  if (envelope) {
    if (response.ok && envelope.code === 0) {
      return envelope.data as T;
    }
    throw new ApiError({
      message: envelope.message || `请求失败（${envelope.code}）`,
      status: response.status,
      code: envelope.code,
      reason: envelope.reason ?? undefined,
      requestId: envelope.request_id ?? envelope.requestId,
      raw: envelope,
    });
  }

  if (!response.ok) {
    throw new ApiError({
      message: `网络请求失败（HTTP ${response.status}）`,
      status: response.status,
      code: response.status,
      raw: payload,
    });
  }

  return payload as T;
}

export function apiGet<T>(
  path: string,
  query?: Record<string, QueryParamValue>,
  options?: Omit<RequestOptions, "method" | "query" | "body">,
): Promise<T> {
  return request<T>(path, { ...options, method: "GET", query });
}

export function apiPost<T>(
  path: string,
  body?: unknown,
  options?: Omit<RequestOptions, "method" | "body">,
): Promise<T> {
  return request<T>(path, { ...options, method: "POST", body });
}

export function apiPut<T>(
  path: string,
  body?: unknown,
  options?: Omit<RequestOptions, "method" | "body">,
): Promise<T> {
  return request<T>(path, { ...options, method: "PUT", body });
}

export function apiDelete<T>(
  path: string,
  options?: Omit<RequestOptions, "method">,
): Promise<T> {
  return request<T>(path, { ...options, method: "DELETE" });
}

export function apiPostForm<T>(
  path: string,
  formData: FormData,
  options?: Omit<RequestOptions, "method" | "body">,
): Promise<T> {
  return request<T>(path, { ...options, method: "POST", body: formData });
}
