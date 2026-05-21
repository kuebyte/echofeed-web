import { useQuery } from "@tanstack/react-query";
import { Award, FileText, HelpCircle, MessageSquare, Sparkles } from "lucide-react";
import { ApiError, getRankRules } from "@/api";
import { queryKeys } from "@/lib/queryClient";
import { useAuthStore } from "@/stores";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Skeleton,
} from "@/components/ui";

export interface RankRulesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const CONTENT_TYPE_META: Record<
  string,
  { label: string; desc: string; icon: typeof FileText }
> = {
  POST: {
    label: "发布帖子",
    desc: "成功发布并在线展示的社区动态，入选精选可获额外加分",
    icon: FileText,
  },
  COMMENT: {
    label: "优质评论",
    desc: "在社区动态下发表公开评论，入选精选评论可获额外加分",
    icon: MessageSquare,
  },
};

/** 社区月度贡献积分规则说明弹窗（对接 GET /api/v1/community/contribution-rank/rules） */
export function RankRulesDialog({ open, onOpenChange }: RankRulesDialogProps) {
  const { isAuthenticated, openAuthModal } = useAuthStore();

  const rulesQuery = useQuery({
    queryKey: queryKeys.rankRules,
    queryFn: () => getRankRules(),
    enabled: open && isAuthenticated,
    staleTime: 10 * 60 * 1000,
  });

  const isUnauthorizedError =
    rulesQuery.error instanceof ApiError && rulesQuery.error.isUnauthorized;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-[18px] border-[#EFF1F3] bg-white sm:max-w-[480px]">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-[#FEF3C7] text-[#D97706]">
              <Award className="h-4 w-4" />
            </span>
            <DialogTitle className="text-[17px] font-bold text-[#0F1419]">
              月度贡献榜积分规则
            </DialogTitle>
          </div>
          <DialogDescription className="text-[13px] text-[#536471]">
            空间与创作者月度贡献分按自然月汇总，发帖与评论获精选后将自动计入当月榜单。
          </DialogDescription>
        </DialogHeader>

        {!isAuthenticated || isUnauthorizedError ? (
          <div className="rounded-[14px] bg-[#F7F8FA] p-6 text-center">
            <HelpCircle className="mx-auto h-7 w-7 text-[#8B98A5]" />
            <p className="mt-2.5 text-[14px] font-semibold text-[#0F1419]">
              登录后查看实时生效的积分规则配置
            </p>
            <p className="mt-1 text-[12px] text-[#536471]">
              贡献榜与积分规则按社区登录态动态下发
            </p>
            <button
              type="button"
              className="mt-4 inline-flex h-9 items-center justify-center rounded-full bg-[#0F1419] px-5 text-[13px] font-semibold text-white transition-colors hover:bg-[#272C30]"
              onClick={() => {
                onOpenChange(false);
                openAuthModal({
                  tab: "login",
                  reason: "登录后查看社区积分规则与月度贡献榜",
                });
              }}
            >
              立即登录
            </button>
          </div>
        ) : rulesQuery.isLoading ? (
          <div className="space-y-3 py-2">
            <Skeleton className="h-20 w-full rounded-[14px]" />
            <Skeleton className="h-20 w-full rounded-[14px]" />
          </div>
        ) : rulesQuery.isError ? (
          <div className="rounded-[14px] bg-rose-50/70 p-4 text-center text-[12px] text-rose-600">
            加载积分规则失败：
            {rulesQuery.error instanceof ApiError
              ? rulesQuery.error.message
              : "请稍后重试"}
          </div>
        ) : (
          <div className="space-y-3 py-1">
            {(rulesQuery.data?.items ?? []).map((item) => {
              const meta = CONTENT_TYPE_META[item.content_type] ?? {
                label: item.content_type,
                desc: "社区有效内容贡献积分项",
                icon: Sparkles,
              };
              const Icon = meta.icon;
              return (
                <div
                  key={item.content_type}
                  className="flex items-start justify-between gap-4 rounded-[14px] bg-[#F7F8FA] p-4"
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#2563EB]">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-[14px] font-semibold text-[#0F1419]">
                        {meta.label}
                      </p>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-[#536471]">
                        {meta.desc}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="rounded-full bg-white px-2.5 py-0.5 text-[12px] font-medium text-[#0F1419] tabular-nums">
                      基础 +{item.base_points} 分
                    </span>
                    <span className="rounded-full bg-[#FEF3C7] px-2.5 py-0.5 text-[12px] font-medium text-[#B45309] tabular-nums">
                      精选 +{item.featured_points} 分
                    </span>
                  </div>
                </div>
              );
            })}

            {rulesQuery.data?.months && rulesQuery.data.months.length > 0 && (
              <div className="rounded-[12px] border border-[#EFF1F3] bg-white px-3.5 py-2.5 text-[12px] text-[#536471]">
                当前开放统计周期：
                <span className="ml-1 font-medium text-[#0F1419] tabular-nums">
                  {rulesQuery.data.months[rulesQuery.data.months.length - 1]} 至{" "}
                  {rulesQuery.data.months[0]}
                </span>
                （共 {rulesQuery.data.months.length} 个月）
              </div>
            )}

            <p className="text-[12px] leading-relaxed text-[#8B98A5]">
              说明：若内容后续下架或删除，系统将自动冲正对应月份积分；月度榜单支持查看前三名空间与本人所在空间的详细贡献明细。
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
