import { Check } from "lucide-react";
import type { StringID, TemplateGroupVO } from "@/types";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui";
import { PRESET_TEMPLATE_CARDS, type PresetTemplateCard } from "./templates";

export interface TemplateSelectionPayload {
  coverTemplateId: string;
  coverBackgroundColor: string;
  templateGroupId?: StringID;
  templateItemId?: StringID;
  templateImageUrl?: string;
}

export interface TemplateGroupPanelProps {
  groups: TemplateGroupVO[];
  loading?: boolean;
  selectedTemplateId: string;
  selectedBgColor: string;
  selectedTemplateItemId: string;
  onSelectPreset: (preset: PresetTemplateCard) => void;
  onSelectBackendTemplate: (payload: TemplateSelectionPayload) => void;
}

/** Screen 3 右下方「发帖模板组」素色纸感卡片与官方模板面板 */
export function TemplateGroupPanel({
  groups,
  loading = false,
  selectedTemplateId,
  selectedBgColor,
  selectedTemplateItemId,
  onSelectPreset,
  onSelectBackendTemplate,
}: TemplateGroupPanelProps) {
  // 展开后端返回的可用模板项（仅保留含有效封面图 URL 的项）
  const backendItems = groups.flatMap((group) =>
    (group.items ?? [])
      .filter((item) => Boolean(item.image_url))
      .map((item, idx) => ({
        groupId: group.id,
        groupName: group.name,
        itemId: item.id,
        imageUrl: item.image_url,
        label: group.items.length > 1 ? `${group.name} #${idx + 1}` : group.name,
      })),
  );

  return (
    <div className="rounded-[16px] bg-[#F7F8FA] p-4">
      <div className="mb-3">
        <div className="flex items-center justify-between">
          <h3 className="text-[14px] font-bold text-[#0F1419]">文字卡模板</h3>
          {backendItems.length > 0 && (
            <span className="text-[11px] font-medium text-[#8B98A5] tabular-nums">
              {backendItems.length} 套可用
            </span>
          )}
        </div>
        <p className="mt-0.5 text-[12px] text-[#536471]">
          纯文字动态可一键套用素色纸感或官方封面模板
        </p>
      </div>

      {/* 后端运营模板图（有数据时优先展示在预设色卡上方） */}
      {loading ? (
        <div className="mb-3 grid grid-cols-4 gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 rounded-[10px] bg-white" />
          ))}
        </div>
      ) : backendItems.length > 0 ? (
        <div className="mb-3.5 space-y-2">
          <p className="text-[11px] font-medium text-[#8B98A5]">官方模板</p>
          <div className="grid grid-cols-4 gap-2">
            {backendItems.slice(0, 8).map((tpl) => {
              const active = selectedTemplateItemId === tpl.itemId;
              return (
                <button
                  key={`${tpl.groupId}_${tpl.itemId}`}
                  type="button"
                  onClick={() =>
                    onSelectBackendTemplate({
                      coverTemplateId: `tpl_group_${tpl.groupId}_${tpl.itemId}`,
                      coverBackgroundColor: "",
                      templateGroupId: tpl.groupId,
                      templateItemId: tpl.itemId,
                      templateImageUrl: tpl.imageUrl,
                    })
                  }
                  className="group flex flex-col items-center gap-1 text-left focus:outline-none"
                >
                  <div
                    className={cn(
                      "relative aspect-[4/5] w-full overflow-hidden rounded-[8px] border transition-colors",
                      active
                        ? "border-[#2563EB] ring-2 ring-[#2563EB]/25"
                        : "border-[#EFF1F3] group-hover:border-[#CBD5E1]",
                    )}
                  >
                    <img
                      src={tpl.imageUrl}
                      alt={tpl.label}
                      className="h-full w-full object-cover"
                    />
                    {active && (
                      <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#2563EB] text-white">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                  </div>
                  <span className="w-full truncate text-center text-[10px] font-medium text-[#536471]">
                    {tpl.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* 4 套素色纸感预设模板 */}
      <div className="space-y-2">
        <p className="text-[11px] font-medium text-[#8B98A5]">素色纸感</p>
        <div className="grid grid-cols-4 gap-2">
          {PRESET_TEMPLATE_CARDS.map((preset) => {
            const isSelected =
              !selectedTemplateItemId &&
              (selectedTemplateId === preset.id ||
                selectedBgColor.toUpperCase() ===
                  preset.hexColor.toUpperCase());

            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectPreset(preset)}
                className="group flex flex-col items-center gap-1 focus:outline-none"
                title={`${preset.name} · ${preset.subtitle}`}
              >
                <div
                  className={cn(
                    "relative flex aspect-[4/5] w-full flex-col justify-between rounded-[8px] border p-2 text-left transition-colors",
                    isSelected && "ring-2 ring-[#2563EB]/30",
                  )}
                  style={{
                    background: preset.gradientCss,
                    borderColor: isSelected ? "#2563EB" : preset.borderColor,
                    color: preset.textColor,
                  }}
                >
                  <span className="line-clamp-2 text-[10px] font-semibold leading-tight">
                    {preset.name}
                  </span>
                  <div className="space-y-1">
                    <div
                      className="h-0.5 w-full rounded-full"
                      style={{ backgroundColor: preset.lineColor }}
                    />
                    <div
                      className="h-0.5 w-2/3 rounded-full"
                      style={{ backgroundColor: preset.lineColor }}
                    />
                  </div>
                  {isSelected && (
                    <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#2563EB] text-white">
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                  )}
                </div>
                <span
                  className={cn(
                    "w-full truncate text-center text-[10px]",
                    isSelected
                      ? "font-semibold text-[#2563EB]"
                      : "font-medium text-[#536471]",
                  )}
                >
                  {preset.name}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
