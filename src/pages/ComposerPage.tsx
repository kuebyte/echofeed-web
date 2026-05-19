import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  Bold,
  CalendarClock,
  Check,
  Code,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Quote,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import {
  ApiError,
  createPost,
  getPostDetail,
  getTagNames,
  getTemplateGroups,
  updatePost,
  uploadFile,
} from "@/api";
import type {
  CreatePostRequest,
  MediaItem,
  PostType,
  PublishMode,
  StringID,
  UpdatePostRequest,
} from "@/types";
import { queryClient, queryKeys } from "@/lib/queryClient";
import { cn, isValidStringID } from "@/lib/utils";
import { useAuthStore, useSpaceStore } from "@/stores";
import {
  Checkbox,
  Input,
  Skeleton,
  Switch,
  Textarea,
} from "@/components/ui";
import {
  dateTimeLocalToUnixSeconds,
  findPresetTemplate,
  formatScheduledLabel,
  getDefaultScheduledDateTimeLocal,
  isHttpImageUrl,
  isValidHexColor,
  LivePreviewCard,
  MediaUploader,
  PRESET_TEMPLATE_CARDS,
  renderTextCardCoverFile,
  TemplateGroupPanel,
  type TemplateSelectionPayload,
  unixSecondsToDateTimeLocal,
  type UploadedImageItem,
  type UploadedVideoState,
  type PresetTemplateCard,
} from "@/components/composer";

const TITLE_MAX_LEN = 50;
const SUMMARY_MAX_LEN = 255;
const CONTENT_MAX_LEN = 1000;

/** 帖子形态分段器选项 */
const POST_TYPE_OPTIONS: Array<{ value: PostType; label: string }> = [
  { value: 1, label: "图文帖" },
  { value: 2, label: "纯文字模板卡" },
  { value: 3, label: "视频帖" },
];

/** 发布方式三态选项 */
const PUBLISH_MODE_OPTIONS: Array<{ value: PublishMode; label: string }> = [
  { value: "immediate", label: "立即发布" },
  { value: "draft", label: "存为草稿" },
  { value: "scheduled", label: "定时发布" },
];

/** 频道投放选项（1=发现广场 discover，2=精选频道 featured） */
const AUDIENCE_CHANNELS = [
  { value: 1, label: "发现广场" },
  { value: 2, label: "精选频道" },
] as const;

/** Screen 3：V2 极简社交风发帖创作台 / 自有动态编辑台 */
export function ComposerPage() {
  const { id } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const isEditMode = Boolean(id && isValidStringID(id));

  const { user, isAuthenticated, requireAuth } = useAuthStore();
  const currentSpaceId = useSpaceStore((s) => s.currentSpaceId);

  const contentRef = useRef<HTMLTextAreaElement>(null);
  const hydratedPostIdRef = useRef<string | null>(null);

  // ==================== 创作表单核心状态 ====================
  const [postType, setPostType] = useState<PostType>(1);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [showSummary, setShowSummary] = useState(false);
  const [content, setContent] = useState("");

  // 图文模式图片列表
  const [images, setImages] = useState<UploadedImageItem[]>([]);
  // 视频模式状态
  const [video, setVideo] = useState<UploadedVideoState>({
    url: "",
    duration: 0,
    coverUrl: "",
    uploadingVideo: false,
    videoProgress: 0,
    uploadingCover: false,
    coverProgress: 0,
  });

  // 纯文字模板与封面背景状态
  const [coverText, setCoverText] = useState("");
  const [coverTemplateId, setCoverTemplateId] = useState<string>(
    PRESET_TEMPLATE_CARDS[0].id,
  );
  const [coverBackgroundColor, setCoverBackgroundColor] = useState<string>(
    PRESET_TEMPLATE_CARDS[0].hexColor,
  );
  const [templateGroupId, setTemplateGroupId] = useState<StringID>("");
  const [templateItemId, setTemplateItemId] = useState<StringID>("");
  const [templateCoverImageUrl, setTemplateCoverImageUrl] = useState<string>("");

  // 标签、投放频道、匿名与发布方式
  const [selectedTagIds, setSelectedTagIds] = useState<StringID[]>([]);
  const [targetAudience, setTargetAudience] = useState<number[]>([1]);
  const [anonymousEnabled, setAnonymousEnabled] = useState(false);
  const [publishMode, setPublishMode] = useState<PublishMode>("immediate");
  const [scheduledLocal, setScheduledLocal] = useState<string>(
    getDefaultScheduledDateTimeLocal,
  );

  const [submitting, setSubmitting] = useState(false);

  // ==================== 远端元数据拉取 ====================
  // 1. 拉取社区标签（优先 target_audience=3 双频道通用，为空兜底 discover=1）
  const tagsQuery = useQuery({
    queryKey: queryKeys.tags(3),
    queryFn: async () => {
      const both = await getTagNames(3);
      if (both.length > 0) {
        return both;
      }
      return getTagNames(1);
    },
    staleTime: 5 * 60 * 1000,
  });

  // 2. 拉取可用发帖模板组（仅勾选精选频道且无专属模板时自动回退拉取发现广场模板）
  const templateAudience = targetAudience.includes(1) ? 1 : 2;
  const templatesQuery = useQuery({
    queryKey: queryKeys.templateGroups(templateAudience),
    queryFn: async () => {
      const list = await getTemplateGroups(templateAudience);
      if (list.length > 0 || templateAudience === 1) {
        return list;
      }
      return getTemplateGroups(1);
    },
    staleTime: 5 * 60 * 1000,
  });

  // 3. 编辑模式拉取原帖完整详情用于表单回填
  const editDetailQuery = useQuery({
    queryKey: queryKeys.postDetail(id ?? ""),
    queryFn: () => getPostDetail(id!),
    enabled: isEditMode,
  });

  // 路由从编辑页切回新建页（/compose/:id -> /compose）时重置表单状态
  useEffect(() => {
    if (!isEditMode && hydratedPostIdRef.current !== null) {
      hydratedPostIdRef.current = null;
      setPostType(1);
      setTitle("");
      setSummary("");
      setShowSummary(false);
      setContent("");
      setImages([]);
      setVideo({
        url: "",
        duration: 0,
        coverUrl: "",
        uploadingVideo: false,
        videoProgress: 0,
        uploadingCover: false,
        coverProgress: 0,
      });
      setCoverText("");
      setCoverTemplateId(PRESET_TEMPLATE_CARDS[0].id);
      setCoverBackgroundColor(PRESET_TEMPLATE_CARDS[0].hexColor);
      setTemplateGroupId("");
      setTemplateItemId("");
      setTemplateCoverImageUrl("");
      setSelectedTagIds([]);
      setTargetAudience([1]);
      setAnonymousEnabled(false);
      setPublishMode("immediate");
      setScheduledLocal(getDefaultScheduledDateTimeLocal());
    }
  }, [id, isEditMode]);

  // 编辑模式回填表单（以主键 id 为去重键，确保每篇帖子仅回填一次）
  useEffect(() => {
    if (!isEditMode || !editDetailQuery.data) {
      return;
    }
    const detail = editDetailQuery.data;
    const detailKey =
      detail.id && detail.id !== "0" ? detail.id : detail.post_id;
    if (hydratedPostIdRef.current === detailKey) {
      return;
    }
    hydratedPostIdRef.current = detailKey;

    const resolvedType: PostType =
      detail.post_type === 2 || detail.post_type === 3 ? detail.post_type : 1;
    setPostType(resolvedType);
    setTitle(detail.title ?? "");
    setSummary(detail.summary ?? "");
    setShowSummary(Boolean(detail.summary));
    setContent(detail.content ?? "");

    // 回填图文图片列表
    const mediaImages = (detail.media ?? [])
      .filter((m) => m.type === 1 && Boolean(m.url))
      .map((m) => m.url);
    const orderedImages =
      mediaImages.length > 0
        ? mediaImages
        : detail.cover_image_url && resolvedType === 1
          ? [detail.cover_image_url]
          : [];
    setImages(
      orderedImages.map((url, idx) => ({
        id: `existing_${idx}_${url.slice(-8)}`,
        url,
        previewUrl: url,
        status: "done",
        progress: 100,
      })),
    );

    // 回填视频字段
    if (resolvedType === 3 || detail.video_url) {
      const videoMedia = (detail.media ?? []).find((m) => m.type === 2);
      setVideo({
        url: detail.video_url || videoMedia?.url || "",
        duration: videoMedia?.duration ?? 0,
        coverUrl:
          detail.cover_url ||
          detail.cover_image_url ||
          videoMedia?.cover_url ||
          "",
        uploadingVideo: false,
        videoProgress: 100,
        uploadingCover: false,
        coverProgress: 100,
      });
    }

    // 回填纯文字模板字段
    if (detail.cover_text) {
      setCoverText(detail.cover_text);
    }
    if (detail.cover_template_id) {
      setCoverTemplateId(detail.cover_template_id);
    }
    if (isValidHexColor(detail.cover_background_color)) {
      setCoverBackgroundColor(detail.cover_background_color);
    }
    if (isValidStringID(detail.template_group_id)) {
      setTemplateGroupId(detail.template_group_id);
    }
    if (isValidStringID(detail.template_item_id)) {
      setTemplateItemId(detail.template_item_id);
    }
    if (resolvedType === 2) {
      // 仅当远端封面为真实可渲染 HTTP(S) 图片时才回填（排除 text://plain 等快捷发帖协议占位符）
      const candidateCover = detail.cover_image_url || detail.cover_url;
      setTemplateCoverImageUrl(
        isHttpImageUrl(candidateCover) ? candidateCover : "",
      );
    }

    // 回填标签与频道
    setSelectedTagIds((detail.tags ?? []).map((t) => t.id));
    if (detail.target_audience?.length) {
      setTargetAudience(detail.target_audience);
    }
    setAnonymousEnabled(Boolean(detail.anonymousEnabled));

    // 回填定时时间或草稿状态
    if (detail.scheduledAt && detail.scheduledAt > Math.floor(Date.now() / 1000)) {
      setPublishMode("scheduled");
      setScheduledLocal(unixSecondsToDateTimeLocal(detail.scheduledAt));
    } else if (detail.status === 0) {
      setPublishMode("draft");
    } else {
      setPublishMode("immediate");
    }
  }, [editDetailQuery.data, isEditMode]);

  // 合并远端标签与编辑回填标签，确保已选标签始终可渲染
  const availableTags = useMemo(() => {
    const map = new Map<StringID, { id: StringID; name: string }>();
    for (const tag of tagsQuery.data ?? []) {
      map.set(tag.id, tag);
    }
    for (const tag of editDetailQuery.data?.tags ?? []) {
      if (!map.has(tag.id)) {
        map.set(tag.id, { id: tag.id, name: tag.name });
      }
    }
    return Array.from(map.values());
  }, [editDetailQuery.data?.tags, tagsQuery.data]);

  const selectedTags = useMemo(
    () => availableTags.filter((tag) => selectedTagIds.includes(tag.id)),
    [availableTags, selectedTagIds],
  );

  // 当前预览卡片使用的封面图 URL
  const previewCoverUrl = useMemo(() => {
    if (postType === 1) {
      const firstReady = images.find((i) => i.status !== "error");
      return firstReady?.url || firstReady?.previewUrl || "";
    }
    if (postType === 3) {
      return video.coverUrl;
    }
    return isHttpImageUrl(templateCoverImageUrl) ? templateCoverImageUrl : "";
  }, [images, postType, templateCoverImageUrl, video.coverUrl]);

  // ==================== 快捷 Markdown 插入 ====================
  const applyMarkdown = (
    prefix: string,
    suffix = "",
    placeholder = "文字内容",
  ) => {
    const el = contentRef.current;
    if (!el) {
      setContent((prev) => `${prev}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = el.selectionStart ?? content.length;
    const end = el.selectionEnd ?? content.length;
    const selected = content.slice(start, end) || placeholder;
    const nextValue =
      content.slice(0, start) + prefix + selected + suffix + content.slice(end);
    setContent(nextValue.slice(0, CONTENT_MAX_LEN));
    window.requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + prefix.length;
      const cursorEnd = cursorStart + selected.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  /** 切换标签选中态（对齐后端 PostTagMaxCount=3 上限） */
  const toggleTag = (tagId: StringID) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((item) => item !== tagId)
        : prev.length >= 3
          ? (toast.info("单篇动态最多选择 3 个话题"), prev)
          : [...prev, tagId],
    );
  };

  /** 切换投放频道 */
  const toggleAudience = (channelVal: number) => {
    setTargetAudience((prev) => {
      if (prev.includes(channelVal)) {
        if (prev.length <= 1) {
          toast.info("请至少保留一个投放频道");
          return prev;
        }
        return prev.filter((item) => item !== channelVal);
      }
      return [...prev, channelVal].sort((a, b) => a - b);
    });
  };

  /** 一键套用右侧素色预设模板 */
  const handleSelectPresetTemplate = (preset: PresetTemplateCard) => {
    setCoverTemplateId(preset.id);
    setCoverBackgroundColor(preset.hexColor);
    setTemplateGroupId("");
    setTemplateItemId("");
    setTemplateCoverImageUrl("");
    if (postType !== 2) {
      setPostType(2);
      toast.success(`已切换为纯文字模板卡，并套用「${preset.name}」`);
    } else {
      toast.success(`已套用「${preset.name}」模板背景`);
    }
  };

  /** 一键套用后端官方模板项 */
  const handleSelectBackendTemplate = (payload: TemplateSelectionPayload) => {
    setCoverTemplateId(payload.coverTemplateId);
    setCoverBackgroundColor(payload.coverBackgroundColor);
    setTemplateGroupId(payload.templateGroupId ?? "");
    setTemplateItemId(payload.templateItemId ?? "");
    setTemplateCoverImageUrl(payload.templateImageUrl ?? "");
    if (postType !== 2) {
      setPostType(2);
    }
    toast.success("已套用官方封面模板");
  };

  // ==================== 表单校验与提交（新建 / 编辑） ====================
  const handleSubmit = async (overrideMode?: PublishMode) => {
    if (!requireAuth("登录后即可发布或保存内容")) {
      return;
    }
    const effectiveMode = overrideMode ?? publishMode;

    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    const trimmedSummary = summary.trim();

    if (!trimmedTitle) {
      toast.error("请输入动态标题");
      return;
    }
    if (Array.from(trimmedTitle).length > TITLE_MAX_LEN) {
      toast.error(`标题不能超过 ${TITLE_MAX_LEN} 字`);
      return;
    }
    if (!trimmedContent) {
      toast.error("请输入正文内容");
      return;
    }
    if (Array.from(trimmedContent).length > CONTENT_MAX_LEN) {
      toast.error(`正文不能超过 ${CONTENT_MAX_LEN} 字`);
      return;
    }
    if (Array.from(trimmedSummary).length > SUMMARY_MAX_LEN) {
      toast.error(`摘要不能超过 ${SUMMARY_MAX_LEN} 字`);
      return;
    }

    // 检查是否有仍在上传中的媒体任务
    if (
      images.some((item) => item.status === "uploading") ||
      video.uploadingVideo ||
      video.uploadingCover
    ) {
      toast.warning("媒体正在上传中，请稍候完成后再提交");
      return;
    }

    // 校验定时发布时间（需晚于当前时间至少 45 秒以兼容后端 30s 最小延迟）
    let scheduledAtUnix: number | undefined;
    if (effectiveMode === "scheduled") {
      const parsed = dateTimeLocalToUnixSeconds(scheduledLocal);
      const nowSec = Math.floor(Date.now() / 1000);
      if (!parsed || parsed <= nowSec + 45) {
        toast.error("定时发布时间须至少晚于当前时间 1 分钟");
        return;
      }
      scheduledAtUnix = parsed;
    }

    // 按内容形态组装并校验媒体字段
    const readyImageUrls = images
      .filter((item) => item.status === "done" && Boolean(item.url))
      .map((item) => item.url);

    let resolvedCoverUrl = "";
    let resolvedCoverImageUrl = "";
    let resolvedCoverType: 1 | 2 | 3 = 1;
    let resolvedMedia: MediaItem[] | undefined;

    if (postType === 1) {
      if (readyImageUrls.length === 0) {
        toast.error("图文帖请至少上传 1 张图片");
        return;
      }
      resolvedCoverType = 1;
      resolvedCoverUrl = readyImageUrls[0];
      resolvedCoverImageUrl = readyImageUrls[0];
    } else if (postType === 3) {
      if (!video.url) {
        toast.error("视频帖请先上传视频文件");
        return;
      }
      if (!video.coverUrl) {
        toast.error("请上传视频封面图");
        return;
      }
      resolvedCoverType = 3;
      resolvedCoverUrl = video.coverUrl;
      resolvedCoverImageUrl = video.coverUrl;
      resolvedMedia = [
        {
          url: video.url,
          type: 2,
          duration: video.duration > 0 ? video.duration : undefined,
          cover_url: video.coverUrl,
        },
      ];
    } else {
      // 纯文字模板卡：仅复用真实 HTTP(S) 官方模板图，若为素色卡或原帖仅含占位符则自动合成封面直传 MinIO
      const validTemplateCover = isHttpImageUrl(templateCoverImageUrl)
        ? templateCoverImageUrl
        : "";
      resolvedCoverType = 2;
      resolvedCoverUrl = validTemplateCover;
      resolvedCoverImageUrl = validTemplateCover;
    }

    setSubmitting(true);
    try {
      // 纯文字模板卡尚未绑定封面 URL 时，使用 Canvas 自动渲染素色封面直传 MinIO
      if (postType === 2 && !resolvedCoverUrl) {
        const preset =
          findPresetTemplate(coverTemplateId, coverBackgroundColor) ??
          PRESET_TEMPLATE_CARDS[0];
        const generatedFile = await renderTextCardCoverFile({
          title: coverText.trim() || trimmedTitle,
          subtitle: trimmedSummary || trimmedContent.slice(0, 42),
          preset,
        });
        if (generatedFile) {
          const uploaded = await uploadFile(generatedFile, "community_post");
          resolvedCoverUrl = uploaded.public_url;
          resolvedCoverImageUrl = uploaded.public_url;
          setTemplateCoverImageUrl(uploaded.public_url);
        } else {
          throw new Error("纯文字封面生成失败，请重试或选择官方模板");
        }
      }

      const validHexBg = isValidHexColor(coverBackgroundColor)
        ? coverBackgroundColor
        : undefined;

      if (isEditMode && id) {
        const updatePayload: UpdatePostRequest = {
          title: trimmedTitle,
          summary: trimmedSummary,
          content: trimmedContent,
          post_type: postType,
          cover_type: resolvedCoverType,
          cover_ratio: 1,
          cover_url: resolvedCoverUrl || undefined,
          cover_image_url: resolvedCoverImageUrl || undefined,
          cover_template_id: postType === 2 ? coverTemplateId : undefined,
          cover_background_color: postType === 2 ? validHexBg : undefined,
          cover_text:
            postType === 2 ? coverText.trim() || trimmedTitle : undefined,
          image_urls: postType === 1 ? readyImageUrls : undefined,
          media: postType === 3 ? resolvedMedia : undefined,
          video_url: postType === 3 ? video.url : undefined,
          tag_ids: selectedTagIds,
          target_audience: targetAudience,
          anonymous_enabled: anonymousEnabled,
          publish_mode: effectiveMode,
          scheduled_at: scheduledAtUnix,
        };

        await updatePost(id, updatePayload);
        void queryClient.invalidateQueries({ queryKey: ["community", "feed"] });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.postDetail(id),
        });
        toast.success(
          effectiveMode === "draft"
            ? "草稿修改已保存"
            : effectiveMode === "scheduled"
              ? "定时发布计划已更新"
              : "动态修改已生效",
        );
        navigate(effectiveMode === "immediate" ? `/posts/${id}` : "/");
      } else {
        const createPayload: CreatePostRequest = {
          title: trimmedTitle,
          summary: trimmedSummary || undefined,
          content: trimmedContent,
          post_type: postType,
          cover_type: resolvedCoverType,
          cover_ratio: 1,
          cover_url: resolvedCoverUrl || undefined,
          cover_image_url: resolvedCoverImageUrl || undefined,
          cover_template_id: postType === 2 ? coverTemplateId : undefined,
          cover_background_color: postType === 2 ? validHexBg : undefined,
          cover_text:
            postType === 2 ? coverText.trim() || trimmedTitle : undefined,
          image_urls: postType === 1 ? readyImageUrls : undefined,
          media: postType === 3 ? resolvedMedia : undefined,
          video_url: postType === 3 ? video.url : undefined,
          video_duration:
            postType === 3 && video.duration > 0 ? video.duration : undefined,
          tag_ids: selectedTagIds,
          target_audience: targetAudience,
          comments_enabled: true,
          anonymous_enabled: anonymousEnabled,
          space_id:
            currentSpaceId && isValidStringID(currentSpaceId)
              ? currentSpaceId
              : undefined,
          template_group_id:
            postType === 2 && isValidStringID(templateGroupId)
              ? templateGroupId
              : undefined,
          template_item_id:
            postType === 2 && isValidStringID(templateItemId)
              ? templateItemId
              : undefined,
          publish_mode: effectiveMode,
          scheduled_at: scheduledAtUnix,
        };

        const result = await createPost(createPayload);
        void queryClient.invalidateQueries({ queryKey: ["community", "feed"] });
        void queryClient.invalidateQueries({
          queryKey: queryKeys.entry(currentSpaceId),
        });

        // 优先使用记录主键 id 跳转，避免传业务 post_id 触发 404
        const createdId =
          result.id && result.id !== "0" ? result.id : result.post_id;
        if (effectiveMode === "draft") {
          toast.success("已存为草稿");
          navigate("/");
        } else if (effectiveMode === "scheduled") {
          const { full } = formatScheduledLabel(scheduledLocal);
          toast.success(`已创建定时发布任务，将于 ${full} 自动上线`);
          navigate("/");
        } else {
          toast.success("发布成功");
          navigate(createdId ? `/posts/${createdId}` : "/");
        }
      }
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "提交失败，请检查表单内容后重试";
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const scheduledFormatted = formatScheduledLabel(scheduledLocal);
  const primaryButtonText = isEditMode
    ? publishMode === "scheduled"
      ? `更新定时 · ${scheduledFormatted.timeOnly}`
      : "保存并发布"
    : publishMode === "scheduled"
      ? `定时发布 · ${scheduledFormatted.timeOnly}`
      : publishMode === "draft"
        ? "保存草稿"
        : "立即发布";

  const titleCount = Array.from(title).length;
  const contentCount = Array.from(content).length;

  return (
    <div className="mx-auto min-h-screen w-full max-w-[960px] bg-white lg:border-x lg:border-[#EFF1F3]">
      {/* 吸顶极简操作栏（移动端避让 AppShell 52px 顶栏，桌面端贴顶） */}
      <header className="sticky top-[52px] z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#EFF1F3] bg-white/95 px-5 py-3 backdrop-blur sm:px-6 lg:top-0">
        {/* 左侧：返回 + 标题 */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-[13px] font-medium text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
          >
            <ArrowLeft className="h-4 w-4" />
            返回
          </button>
          <span className="h-4 w-px bg-[#EFF1F3]" />
          <h1 className="text-[15px] font-bold text-[#0F1419]">
            {isEditMode ? "编辑动态" : "发布动态"}
          </h1>
        </div>

        {/* 中间：3 态内容形态分段胶囊 */}
        <div
          role="tablist"
          aria-label="内容形态切换"
          className="inline-flex items-center rounded-full bg-[#F7F8FA] p-1"
        >
          {POST_TYPE_OPTIONS.map((opt) => {
            const active = postType === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setPostType(opt.value)}
                className={cn(
                  "rounded-full px-3.5 py-1 text-[12px] font-medium transition-colors sm:text-[13px]",
                  active
                    ? "bg-[#0F1419] text-white"
                    : "text-[#536471] hover:text-[#0F1419]",
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* 右侧：存为草稿 + 主发布按钮 */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit("draft")}
            className="inline-flex h-8 items-center justify-center rounded-full border border-[#E5E7EB] bg-white px-3.5 text-[13px] font-medium text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419] disabled:opacity-50"
          >
            存为草稿
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSubmit()}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-[13px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {primaryButtonText}
          </button>
        </div>
      </header>

      {/* 游客态温和提示条 */}
      {!isAuthenticated && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EFF1F3] bg-[#F7F8FA] px-5 py-2.5 text-[12px] text-[#536471] sm:px-6">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-[#2563EB]" />
            当前为未登录状态，上传媒体或发布动态时将唤起登录。
          </span>
          <button
            type="button"
            onClick={() => requireAuth("登录后即可上传媒体并发布你的动态")}
            className="rounded-full bg-[#0F1419] px-3.5 py-1 text-[12px] font-medium text-white transition-colors hover:bg-[#272C30]"
          >
            立即登录
          </button>
        </div>
      )}

      {/* 编辑模式加载骨架或错误态 */}
      {isEditMode && editDetailQuery.isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="space-y-4 p-6">
            <Skeleton className="h-32 w-full rounded-[12px]" />
            <Skeleton className="h-9 w-2/3" />
            <Skeleton className="h-44 w-full" />
          </div>
          <div className="space-y-4 border-t border-[#EFF1F3] p-5 lg:border-l lg:border-t-0">
            <Skeleton className="h-72 w-full rounded-[16px]" />
            <Skeleton className="h-40 w-full rounded-[16px]" />
          </div>
        </div>
      ) : isEditMode && editDetailQuery.isError ? (
        <div className="px-6 py-16 text-center">
          <p className="text-[16px] font-semibold text-[#0F1419]">
            未能加载待编辑的动态详情
          </p>
          <p className="mt-1 text-[13px] text-[#536471]">
            {editDetailQuery.error instanceof ApiError
              ? editDetailQuery.error.message
              : "内容可能已被删除或当前账号无权查看"}
          </p>
          <div className="mt-5 flex justify-center gap-2.5">
            <button
              type="button"
              onClick={() => navigate("/")}
              className="inline-flex h-9 items-center justify-center rounded-full border border-[#E5E7EB] px-4 text-[13px] font-medium text-[#536471] hover:bg-[#F7F8FA]"
            >
              返回首页
            </button>
            <button
              type="button"
              onClick={() => void editDetailQuery.refetch()}
              className="inline-flex h-9 items-center justify-center rounded-full bg-[#0F1419] px-5 text-[13px] font-semibold text-white hover:bg-[#272C30]"
            >
              重试
            </button>
          </div>
        </div>
      ) : (
        /* ==================== 双栏创作主体（左纯白主编辑区 / 右 300px 柔和辅栏） ==================== */
        <div className="grid grid-cols-1 items-start lg:grid-cols-[minmax(0,1fr)_300px]">
          {/* 左侧主编辑区 */}
          <section className="px-5 py-6 sm:px-6">
            {/* 1. 媒体直传区 */}
            <MediaUploader
              postType={postType}
              images={images}
              onImagesChange={setImages}
              video={video}
              onVideoChange={setVideo}
              coverText={coverText}
              onCoverTextChange={setCoverText}
              coverTemplateId={coverTemplateId}
              coverBackgroundColor={coverBackgroundColor}
              templateCoverImageUrl={templateCoverImageUrl}
            />

            {/* 2. 标题输入行 */}
            <div className="mt-6 border-b border-[#EFF1F3] pb-3">
              <div className="flex items-center gap-3">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={TITLE_MAX_LEN}
                  placeholder="输入一个清晰的标题..."
                  className="w-full bg-transparent text-[20px] font-bold tracking-tight text-[#0F1419] placeholder:font-medium placeholder:text-[#8B98A5] focus:outline-none sm:text-[22px]"
                />
                <span
                  className={cn(
                    "shrink-0 text-[12px] tabular-nums",
                    titleCount > TITLE_MAX_LEN - 5
                      ? "text-[#F43F5E]"
                      : "text-[#8B98A5]",
                  )}
                >
                  {titleCount}/{TITLE_MAX_LEN}
                </span>
              </div>
            </div>

            {/* 3. Markdown 快捷工具条 + 可选摘要开关 */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-0.5 text-[#536471]">
                <button
                  type="button"
                  onClick={() => applyMarkdown("**", "**", "加粗文字")}
                  className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
                  title="加粗"
                  aria-label="加粗"
                >
                  <Bold className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => applyMarkdown("*", "*", "斜体文字")}
                  className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
                  title="斜体"
                  aria-label="斜体"
                >
                  <Italic className="h-4 w-4" />
                </button>
                <span className="mx-1 h-4 w-px bg-[#EFF1F3]" />
                <button
                  type="button"
                  onClick={() => applyMarkdown("\n- ", "", "列表项")}
                  className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
                  title="无序列表"
                  aria-label="无序列表"
                >
                  <List className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => applyMarkdown("\n1. ", "", "有序条目")}
                  className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
                  title="有序列表"
                  aria-label="有序列表"
                >
                  <ListOrdered className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => applyMarkdown("\n> ", "", "引用观点")}
                  className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
                  title="引用"
                  aria-label="引用"
                >
                  <Quote className="h-4 w-4" />
                </button>
                <span className="mx-1 h-4 w-px bg-[#EFF1F3]" />
                <button
                  type="button"
                  onClick={() =>
                    applyMarkdown("[", "](https://example.com)", "链接文字")
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
                  title="插入链接"
                  aria-label="插入链接"
                >
                  <Link2 className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => applyMarkdown("\n```\n", "\n```\n", "代码片段")}
                  className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
                  title="代码块"
                  aria-label="代码块"
                >
                  <Code className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowSummary((v) => !v)}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#2563EB]" />
                {showSummary ? "收起摘要" : "自定义摘要（选填）"}
              </button>
            </div>

            {/* 可选摘要输入栏 */}
            {showSummary && (
              <div className="mt-2.5">
                <Input
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  maxLength={SUMMARY_MAX_LEN}
                  placeholder="可选摘要（最多 255 字，留空将自动截取正文前段）"
                  className="h-9 rounded-[10px] border-[#E5E7EB] bg-[#F7F8FA] text-[13px] focus-visible:bg-white"
                />
              </div>
            )}

            {/* 4. 正文编辑区 */}
            <div className="mt-2.5">
              <Textarea
                ref={contentRef}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={CONTENT_MAX_LEN}
                rows={9}
                placeholder="有什么新鲜事、日常记录或想法想分享？（支持 Markdown 排版）"
                className="min-h-[200px] resize-y border-0 bg-transparent px-0 py-1 text-[15px] leading-relaxed text-[#0F1419] shadow-none placeholder:text-[#8B98A5] focus-visible:ring-0"
              />
              <div className="flex items-center justify-end border-b border-[#EFF1F3] pb-3 text-[12px] text-[#8B98A5] tabular-nums">
                <span
                  className={
                    contentCount > CONTENT_MAX_LEN - 50 ? "text-[#F43F5E]" : ""
                  }
                >
                  {contentCount} / {CONTENT_MAX_LEN} 字
                </span>
              </div>
            </div>

            {/* 5. 发布配置区（4 行克制排布） */}
            <div className="mt-5 space-y-4">
              {/* 行 1：选择话题 */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
                <span className="w-20 shrink-0 pt-1 text-[13px] font-medium text-[#536471]">
                  选择话题
                </span>
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  {tagsQuery.isLoading ? (
                    <>
                      <Skeleton className="h-7 w-20 rounded-full" />
                      <Skeleton className="h-7 w-24 rounded-full" />
                      <Skeleton className="h-7 w-16 rounded-full" />
                    </>
                  ) : availableTags.length > 0 ? (
                    availableTags.map((tag) => {
                      const active = selectedTagIds.includes(tag.id);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() => toggleTag(tag.id)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-medium transition-colors",
                            active
                              ? "border-[#0F1419] bg-[#0F1419] text-white"
                              : "border-[#E5E7EB] bg-white text-[#536471] hover:border-[#CBD5E1] hover:text-[#0F1419]",
                          )}
                        >
                          {active && <Check className="h-3 w-3 stroke-[2.5]" />}
                          #{tag.name}
                        </button>
                      );
                    })
                  ) : (
                    <span className="text-[12px] text-[#8B98A5]">
                      暂无可选话题，可直接发布
                    </span>
                  )}
                </div>
              </div>

              {/* 行 2：投放频道 */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                <span className="w-20 shrink-0 text-[13px] font-medium text-[#536471]">
                  投放频道
                </span>
                <div className="flex flex-wrap items-center gap-5">
                  {AUDIENCE_CHANNELS.map((channel) => {
                    const checked = targetAudience.includes(channel.value);
                    const checkboxId = `composer-channel-${channel.value}`;
                    return (
                      <label
                        key={channel.value}
                        htmlFor={checkboxId}
                        className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-[#0F1419]"
                      >
                        <Checkbox
                          id={checkboxId}
                          checked={checked}
                          onCheckedChange={() => toggleAudience(channel.value)}
                        />
                        <span>{channel.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 行 3：匿名发布 */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                <span className="w-20 shrink-0 text-[13px] font-medium text-[#536471]">
                  匿名发布
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <Switch
                    id="composer-anonymous"
                    checked={anonymousEnabled}
                    onCheckedChange={setAnonymousEnabled}
                  />
                  <label
                    htmlFor="composer-anonymous"
                    className="cursor-pointer text-[13px] font-medium text-[#0F1419]"
                  >
                    以匿名身份发表
                  </label>
                  <span className="text-[12px] text-[#8B98A5]">
                    开启后隐藏真实昵称与头像
                  </span>
                </div>
              </div>

              {/* 行 4：发布方式 + 定时时间选择器 */}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
                <span className="w-20 shrink-0 pt-1.5 text-[13px] font-medium text-[#536471]">
                  发布方式
                </span>
                <div className="flex-1 space-y-2.5">
                  <div className="inline-flex rounded-full bg-[#F7F8FA] p-1">
                    {PUBLISH_MODE_OPTIONS.map((opt) => {
                      const active = publishMode === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setPublishMode(opt.value)}
                          className={cn(
                            "rounded-full px-3.5 py-1 text-[12px] font-medium transition-colors",
                            active
                              ? "bg-[#0F1419] text-white"
                              : "text-[#536471] hover:text-[#0F1419]",
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>

                  {publishMode === "scheduled" && (
                    <div className="flex flex-wrap items-center gap-2.5 rounded-[12px] bg-[#F7F8FA] px-3.5 py-2.5">
                      <CalendarClock className="h-4 w-4 shrink-0 text-[#2563EB]" />
                      <span className="text-[12px] font-medium text-[#536471]">
                        定时上线时间：
                      </span>
                      <input
                        type="datetime-local"
                        value={scheduledLocal}
                        onChange={(e) => setScheduledLocal(e.target.value)}
                        className="rounded-lg border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] font-medium text-[#0F1419] tabular-nums focus:border-[#2563EB] focus:outline-none"
                      />
                      <span className="text-[12px] text-[#8B98A5]">
                        到点自动上线展示
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 右侧柔和辅栏：实时预览 + 文字卡模板组 */}
          <aside className="space-y-4 border-t border-[#EFF1F3] p-5 lg:sticky lg:top-[57px] lg:border-l lg:border-t-0">
            <LivePreviewCard
              postType={postType}
              title={title}
              summary={summary}
              content={content}
              coverImageUrl={previewCoverUrl}
              imageCount={images.filter((i) => i.status !== "error").length}
              videoDuration={video.duration}
              coverText={coverText}
              coverTemplateId={coverTemplateId}
              coverBackgroundColor={coverBackgroundColor}
              selectedTags={selectedTags}
              anonymousEnabled={anonymousEnabled}
              publishMode={publishMode}
              scheduledLocal={scheduledLocal}
              user={user}
            />

            <TemplateGroupPanel
              groups={templatesQuery.data ?? []}
              loading={templatesQuery.isLoading}
              selectedTemplateId={coverTemplateId}
              selectedBgColor={coverBackgroundColor}
              selectedTemplateItemId={templateItemId}
              onSelectPreset={handleSelectPresetTemplate}
              onSelectBackendTemplate={handleSelectBackendTemplate}
            />
          </aside>
        </div>
      )}
    </div>
  );
}

export default ComposerPage;
