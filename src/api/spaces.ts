import type {
  CreateSpaceInput,
  ListSpacesParams,
  SpaceInfo,
  SpaceListResult,
  SpaceMembershipResult,
  StringID,
  UpdateSpaceInput,
} from "@/types";
import { apiGet, apiPost, apiPut } from "./http";

/** 分页查询社区空间/圈子列表（支持关键词检索名称或 slug） */
export function listSpaces(params: ListSpacesParams = {}): Promise<SpaceListResult> {
  return apiGet<SpaceListResult>("/api/v1/spaces", {
    page: params.page ?? 1,
    page_size: params.page_size ?? 20,
    visibility: params.visibility,
    keyword: params.keyword?.trim() || undefined,
  });
}

/** 查询单个空间详情 */
export function getSpace(id: StringID): Promise<SpaceInfo> {
  return apiGet<SpaceInfo>(`/api/v1/spaces/${encodeURIComponent(id)}`);
}

/** 创建新空间（创建者自动成为 owner） */
export function createSpace(input: CreateSpaceInput): Promise<SpaceInfo> {
  return apiPost<SpaceInfo>("/api/v1/spaces", input);
}

/** 更新空间资料（仅管理员或空间 owner/moderator 可操作） */
export function updateSpace(
  id: StringID,
  input: UpdateSpaceInput,
): Promise<SpaceInfo> {
  return apiPut<SpaceInfo>(`/api/v1/spaces/${encodeURIComponent(id)}`, input);
}

/** 加入公开空间（幂等） */
export function joinSpace(id: StringID): Promise<SpaceMembershipResult> {
  return apiPost<SpaceMembershipResult>(
    `/api/v1/spaces/${encodeURIComponent(id)}/join`,
  );
}

/** 退出指定空间 */
export function leaveSpace(id: StringID): Promise<null> {
  return apiPost<null>(`/api/v1/spaces/${encodeURIComponent(id)}/leave`);
}
