/** 对象存储直传业务域 */
export type UploadBusinessType =
  | "community_media"
  | "community_post"
  | "community_clue"
  | "community_avatar";

/** POST /api/v1/upload/universal-presigned-url 入参 */
export interface PresignedUploadRequest {
  business_type?: UploadBusinessType;
  file_name: string;
  content_type: string;
  file_size?: number;
}

/** 预签名直传参数响应 */
export interface PresignedUploadResponse {
  upload_url: string;
  method: string;
  object_key: string;
  public_url: string;
  headers?: Record<string, string>;
  expire_at: number;
}

/** 直传进度信息 */
export interface UploadProgressInfo {
  percent: number;
  loaded: number;
  total: number;
}

/** 完整直传返回结构 */
export interface UploadFileResult {
  public_url: string;
  object_key: string;
  presigned: PresignedUploadResponse;
}
