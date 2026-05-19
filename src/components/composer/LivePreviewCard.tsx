import {
  Clock,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  Play,
  Share2,
  ShieldQuestion,
} from "lucide-react";
import type { PostType, PublishMode, TagNameItem, UserInfo } from "@/types";
import { formatDuration, getAvatarFallback } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui";
import {
  findPresetTemplate,
  formatScheduledLabel,
  isHttpImageUrl,
  PRESET_TEMPLATE_CARDS,
} from "./templates";

export interface LivePreviewCardProps {
  postType: PostType;
  title: string;
  summary: string;
  content: string;
  coverImageUrl: string;
  imageCount: number;
  videoDuration: number;
  coverText: string;
  coverTemplateId: string;
  coverBackgroundColor: string;
  selectedTags: TagNameItem[];
  anonymousEnabled: boolean;
  publishMode: PublishMode;
  scheduledLocal: string;
  user: UserInfo | null;
}

/** Screen 3 右侧「实时动态预览」组件（对齐 V2 单列时间流风格） */
export function LivePreviewCard({
  postType,
  title,
  summary,
  content,
  coverImageUrl,
  imageCount,
  videoDuration,
  coverText,
  coverTemplateId,
  coverBackgroundColor,
  selectedTags,
  anonymousEnabled,
  publishMode,
  scheduledLocal,
  user,
}: LivePreviewCardProps) {
  const activePreset =
    findPresetTemplate(coverTemplateId, coverBackgroundColor) ??
    PRESET_TEMPLATE_CARDS[0];

  const displayTitle = title.trim() || "输入动态标题，实时预览发布效果";
  const displayExcerpt =
    summary.trim() ||
    content
      .replace(/[#>*`[\]()]/g, "")
      .trim()
      .slice(0, 88);
  const displayAuthor = anonymousEnabled
    ? "匿名成员"
    : user?.nickname || user?.username || "EchoFeed 成员";

  const timeStatusLabel =
    publishMode === "scheduled"
      ? `定时 ${formatScheduledLabel(scheduledLocal).timeOnly}`
      : publishMode === "draft"
        ? "草稿"
        : "刚刚";

  const hasValidTemplateCover = postType === 2 && isHttpImageUrl(coverImageUrl);

  return (
    <div className="rounded-[16px] bg-[#F7F8FA] p-4">
      {/* 标题行 + 轻盈 live 指示 */}
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="text-[14px] font-bold text-[#0F1419]">实时预览</h3>
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#10B981]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
            live
          </span>
        </div>
        {publishMode === "scheduled" && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#EFF6FF] px-2 py-0.5 text-[11px] font-medium text-[#2563EB]">
            <Clock className="h-3 w-3" />
            定时
          </span>
        )}
      </div>

      {/* V2 风格模拟单列时间流动态 */}
      <div className="rounded-[12px] border border-[#EFF1F3] bg-white p-3.5">
        {/* 顶行：作者头像 + 昵称 + 时间 */}
        <div className="flex items-center gap-2.5">
          {anonymousEnabled ? (
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F7F8FA] text-[#536471]">
              <ShieldQuestion className="h-4 w-4" />
            </span>
          ) : (
            <Avatar className="h-8 w-8 shrink-0 border border-[#EFF1F3]">
              {user?.avatar_url ? (
                <AvatarImage src={user.avatar_url} alt={displayAuthor} />
              ) : null}
              <AvatarFallback className="bg-[#F7F8FA] text-[11px] font-semibold text-[#0F1419]">
                {getAvatarFallback(displayAuthor)}
              </AvatarFallback>
            </Avatar>
          )}
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[13px] font-semibold text-[#0F1419]">
              {displayAuthor}
            </p>
            <p className="text-[11px] text-[#8B98A5]">{timeStatusLabel}</p>
          </div>
        </div>

        {/* 正文与标签 */}
        <div className="mt-2.5 space-y-1.5">
          <h4 className="line-clamp-2 text-[14px] font-semibold leading-snug text-[#0F1419]">
            {displayTitle}
          </h4>
          {displayExcerpt && (
            <p className="line-clamp-3 text-[12px] leading-relaxed text-[#536471]">
              {displayExcerpt}
            </p>
          )}
          {selectedTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {selectedTags.slice(0, 4).map((tag) => (
                <span
                  key={tag.id}
                  className="text-[12px] font-medium text-[#2563EB]"
                >
                  #{tag.name}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* 媒体预览区域：图文 / 纯文字模板卡 / 视频 */}
        <div className="mt-3 overflow-hidden rounded-[10px] border border-[#EFF1F3]">
          {postType === 2 ? (
            <div
              className="relative flex aspect-[4/3] flex-col justify-between p-4 transition-colors"
              style={
                hasValidTemplateCover
                  ? {
                      backgroundImage: `linear-gradient(180deg, rgba(15,20,25,0.16), rgba(15,20,25,0.48)), url(${coverImageUrl})`,
                      backgroundSize: "cover",
                      backgroundPosition: "center",
                      color: "#FFFFFF",
                    }
                  : {
                      background: activePreset.gradientCss,
                      color: activePreset.textColor,
                    }
              }
            >
              <span className="text-[10px] font-medium opacity-70">
                EchoFeed
              </span>
              <p className="my-auto line-clamp-3 text-[15px] font-bold leading-snug">
                {coverText.trim() || displayTitle}
              </p>
              <div className="flex items-center gap-1 opacity-40">
                <span className="h-0.5 w-6 rounded-full bg-current" />
                <span className="h-0.5 w-2 rounded-full bg-current" />
              </div>
            </div>
          ) : (
            <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#F7F8FA]">
              {coverImageUrl ? (
                <img
                  src={coverImageUrl}
                  alt="动态封面预览"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 text-[#8B98A5]">
                  <ImageIcon className="h-6 w-6 stroke-[1.5]" />
                  <span className="text-[11px]">
                    {postType === 3 ? "上传视频后显示封面" : "上传图片后显示预览"}
                  </span>
                </div>
              )}

              {postType === 1 && imageCount > 1 && (
                <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white tabular-nums">
                  1/{imageCount}
                </span>
              )}

              {postType === 3 && (
                <>
                  <span className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white">
                    <Play className="ml-0.5 h-4 w-4 fill-white" />
                  </span>
                  <span className="absolute bottom-2 right-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums">
                    {formatDuration(videoDuration)}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {/* 底部轻盈互动行 */}
        <div className="mt-3 flex items-center gap-5 border-t border-[#EFF1F3] pt-2.5 text-[12px] text-[#8B98A5]">
          <span className="inline-flex items-center gap-1 tabular-nums">
            <MessageCircle className="h-3.5 w-3.5" />0
          </span>
          <span className="inline-flex items-center gap-1 tabular-nums">
            <Heart className="h-3.5 w-3.5" />0
          </span>
          <span className="inline-flex items-center gap-1">
            <Share2 className="h-3.5 w-3.5" />
            分享
          </span>
        </div>
      </div>
    </div>
  );
}
