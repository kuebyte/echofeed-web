import type {
  PresignedUploadRequest,
  PresignedUploadResponse,
  UploadBusinessType,
  UploadFileResult,
  UploadProgressInfo,
} from "@/types";
import { apiPost } from "./http";

/** 向社区网关申请 MinIO/S3 预签名直传地址 */
export function getPresignedUploadUrl(
  req: PresignedUploadRequest,
): Promise<PresignedUploadResponse> {
  return apiPost<PresignedUploadResponse>(
    "/api/v1/upload/universal-presigned-url",
    {
      business_type: req.business_type ?? "community_media",
      file_name: req.file_name,
      content_type: req.content_type || "application/octet-stream",
      file_size: req.file_size,
    },
  );
}

/** 使用 XMLHttpRequest 将文件二进制直传至预签名 URL，严格透传服务端返回 headers 并回调实时进度 */
export function uploadFileToPresignedUrl(
  file: File | Blob,
  presigned: PresignedUploadResponse,
  options?: {
    onProgress?: (info: UploadProgressInfo) => void;
    signal?: AbortSignal;
  },
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const method = (presigned.method || "PUT").toUpperCase();

    const handleAbort = () => {
      xhr.abort();
      reject(new DOMException("上传已取消", "AbortError"));
    };

    if (options?.signal) {
      if (options.signal.aborted) {
        reject(new DOMException("上传已取消", "AbortError"));
        return;
      }
      options.signal.addEventListener("abort", handleAbort, { once: true });
    }

    const cleanup = () => {
      options?.signal?.removeEventListener("abort", handleAbort);
    };

    xhr.open(method, presigned.upload_url, true);

    // 透传预签名返回的所有签名请求头（如 Content-Type）
    let hasContentType = false;
    if (presigned.headers) {
      for (const [key, value] of Object.entries(presigned.headers)) {
        if (key.toLowerCase() === "content-type") {
          hasContentType = true;
        }
        xhr.setRequestHeader(key, value);
      }
    }
    if (!hasContentType && file.type) {
      xhr.setRequestHeader("Content-Type", file.type);
    }

    xhr.upload.onprogress = (event) => {
      if (!options?.onProgress) {
        return;
      }
      const total = event.lengthComputable ? event.total : file.size || 0;
      const loaded = event.loaded;
      const percent = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
      options.onProgress({ percent, loaded, total });
    };

    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        options?.onProgress?.({
          percent: 100,
          loaded: file.size || 0,
          total: file.size || 0,
        });
        resolve();
      } else {
        reject(new Error(`对象存储直传失败（HTTP ${xhr.status}）`));
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error("对象存储直传网络异常，请检查 MinIO 连通性或跨域配置"));
    };

    xhr.onabort = () => {
      cleanup();
    };

    xhr.send(file);
  });
}

/** 一步完成“申请预签名 URL -> XHR 进度直传对象存储 -> 返回 public_url” */
export async function uploadFile(
  file: File,
  businessType: UploadBusinessType = "community_post",
  options?: {
    onProgress?: (info: UploadProgressInfo) => void;
    signal?: AbortSignal;
  },
): Promise<UploadFileResult> {
  const presigned = await getPresignedUploadUrl({
    business_type: businessType,
    file_name: file.name,
    content_type: file.type || "application/octet-stream",
    file_size: file.size,
  });
  await uploadFileToPresignedUrl(file, presigned, options);
  return {
    public_url: presigned.public_url,
    object_key: presigned.object_key,
    presigned,
  };
}
