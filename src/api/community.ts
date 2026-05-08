import type {
  BatchGetPostsResult,
  BrowseDurationResult,
  CommunityScene,
  CreatePostRequest,
  CreatePostResult,
  EntryConfig,
  FeedResponse,
  GetFeedParams,
  MutationSuccessResult,
  PostDetailVO,
  StringID,
  SubmitClueInput,
  SubmitClueResult,
  TagNameItem,
  TagNamesResult,
  TemplateGroupVO,
  TemplateGroupsResult,
  ToggleLikeRequest,
  ToggleLikeResult,
  UpdatePostRequest,
} from "@/types";
import { generateUUID } from "@/lib/utils";
import { apiDelete, apiGet, apiPost, apiPostForm, apiPut } from "./http";

/** 获取社区推荐 Feed 流（支持游客与登录态，同 session_id 翻页零重复） */
export function getFeed(params: GetFeedParams = {}): Promise<FeedResponse> {
  return apiGet<FeedResponse>("/api/v1/community/feed", {
    scene: params.scene ?? "discover",
    session_id: params.session_id,
    page_index: params.page_index ?? 0,
    page_size: params.page_size,
    debug: params.debug ? true : undefined,
  });
}

/** 批量查询帖子卡片详情（单次最多 50 个，支持游客与登录态） */
export function batchGetPosts(
  postIds: StringID[],
  scene?: CommunityScene,
): Promise<BatchGetPostsResult> {
  return apiGet<BatchGetPostsResult>("/api/v1/community/posts", {
    postIds,
    scene,
  });
}

/** 查询单帖完整详情（支持游客与登录态） */
export function getPostDetail(id: StringID): Promise<PostDetailVO> {
  return apiGet<PostDetailVO>(`/api/v1/community/posts/${encodeURIComponent(id)}`);
}

/** C 端发布新帖（自动附加 X-Idempotency-Key 防重复提交） */
export function createPost(
  input: CreatePostRequest,
  options?: { idempotencyKey?: string; requestId?: string },
): Promise<CreatePostResult> {
  const headers: Record<string, string> = {
    "X-Idempotency-Key": options?.idempotencyKey ?? generateUUID(),
  };
  if (options?.requestId) {
    headers["X-Request-Id"] = options.requestId;
  }
  return apiPost<CreatePostResult>("/api/v1/community/posts", input, { headers });
}

/** C 端编辑自有帖子 */
export function updatePost(
  id: StringID,
  input: UpdatePostRequest,
): Promise<MutationSuccessResult> {
  return apiPut<MutationSuccessResult>(
    `/api/v1/community/posts/${encodeURIComponent(id)}`,
    input,
  );
}

/** C 端删除/下架自有帖子 */
export function deletePost(id: StringID): Promise<MutationSuccessResult> {
  return apiDelete<MutationSuccessResult>(
    `/api/v1/community/posts/${encodeURIComponent(id)}`,
  );
}

/** 帖子点赞或取消点赞 */
export function togglePostLike(input: ToggleLikeRequest): Promise<ToggleLikeResult> {
  const { scene, ...body } = input;
  return apiPost<ToggleLikeResult>("/api/v1/community/posts/like", body, {
    query: scene ? { scene } : undefined,
  });
}

/** 提交社区投稿线索（multipart/form-data，支持直传图片 URL 或本地 JPEG/PNG 文件） */
export function submitClue(input: SubmitClueInput): Promise<SubmitClueResult> {
  const form = new FormData();
  form.append("description", input.description);
  form.append("content_source", String(input.content_source));
  if (input.anonymousEnabled !== undefined) {
    form.append("anonymousEnabled", input.anonymousEnabled ? "true" : "false");
  }
  if (input.intent_tags?.length) {
    for (const tagId of input.intent_tags) {
      form.append("intent_tags", tagId);
    }
  }
  if (input.contact_value && input.contact_type) {
    form.append("contact_type", String(input.contact_type));
    form.append("contact_value", input.contact_value);
  }
  if (input.imageUrls?.length) {
    for (const url of input.imageUrls) {
      form.append("images", url);
    }
  } else if (input.files?.length) {
    for (const file of input.files) {
      form.append("images", file);
    }
  }
  return apiPostForm<SubmitClueResult>("/api/v1/community/clues", form);
}

/** 查询社区入口开关与“新内容”红点态 */
export function getEntry(): Promise<EntryConfig> {
  return apiGet<EntryConfig>("/api/v1/community/entry");
}

/** 上报社区入口点击（消除新内容红点） */
export function recordEntryClick(): Promise<MutationSuccessResult> {
  return apiPost<MutationSuccessResult>("/api/v1/community/entry/click");
}

/** 查询社区顶层标签名称列表（1=discover，2=featured，3=双频道通用） */
export async function getTagNames(targetAudience: number): Promise<TagNameItem[]> {
  const res = await apiGet<TagNamesResult>("/api/v1/community/tags/names", {
    target_audience: targetAudience,
  });
  return res?.names ?? [];
}

/** 查询可用发帖模板组列表 */
export async function getTemplateGroups(
  targetAudience = 1,
): Promise<TemplateGroupVO[]> {
  const res = await apiGet<TemplateGroupsResult>(
    "/api/v1/community/template-groups",
    { target_audience: targetAudience },
  );
  return res?.list ?? [];
}

/** 查询当日频道累计浏览时长与放行态（门禁关闭时可选调用） */
export function getBrowseDuration(
  scene: CommunityScene = "featured",
): Promise<BrowseDurationResult> {
  return apiGet<BrowseDurationResult>("/api/v1/community/browse-duration", {
    scene,
  });
}
