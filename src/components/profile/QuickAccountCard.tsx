import { useNavigate } from "react-router-dom";
import {
  ChevronRight,
  Compass,
  PenLine,
  Radio,
  Trophy,
} from "lucide-react";
import { getAvatarFallback, getRoleLabel } from "@/lib/utils";
import { useAuthStore, useSpaceStore } from "@/stores";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui";

/** Screen 5 右侧轻辅栏账号卡：未登录展示极简登录引导，已登录展示个人名片与发动态入口 */
export function QuickAccountCard() {
  const navigate = useNavigate();
  const { user, isAuthenticated, openAuthModal } = useAuthStore();
  // 直接订阅 currentSpaceId 与 spaces，确保异步拉取或切圈后名片展示实时同步
  const currentSpaceId = useSpaceStore((s) => s.currentSpaceId);
  const spaces = useSpaceStore((s) => s.spaces);

  const currentSpace =
    (currentSpaceId
      ? spaces.find((item) => item.space_id === currentSpaceId)
      : undefined) ?? spaces[0];

  // 未登录态：纯净引导卡片，统一唤起全局登录弹窗
  if (!isAuthenticated || !user) {
    return (
      <section className="rounded-[16px] bg-[#F7F8FA] p-5">
        <div className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-[#2563EB] text-white">
          <Radio className="h-5 w-5" />
        </div>

        <h3 className="mt-3.5 text-[16px] font-bold tracking-tight text-[#0F1419]">
          登录 EchoFeed
        </h3>
        <p className="mt-1.5 text-[13px] leading-relaxed text-[#536471]">
          登录后即可查看互动消息、完善个人资料、发布动态并与大家交流讨论。
        </p>

        <button
          type="button"
          onClick={() => openAuthModal({ tab: "login" })}
          className="mt-4 flex h-10 w-full items-center justify-center rounded-full bg-[#0F1419] text-[14px] font-semibold text-white transition-colors hover:bg-[#272C30]"
        >
          登录 / 注册
        </button>

        <p className="mt-3 text-center text-[12px] text-[#8B98A5]">
          游客也可直接浏览公开内容
        </p>
      </section>
    );
  }

  const displayName = user.nickname || user.username;
  const roleLabel = getRoleLabel(user.role);

  // 已登录态：极简个人名片卡
  return (
    <section className="rounded-[16px] bg-[#F7F8FA] p-5">
      <div className="flex items-center gap-3">
        <Avatar className="h-12 w-12 shrink-0 border border-[#EFF1F3]">
          {user.avatar_url ? (
            <AvatarImage src={user.avatar_url} alt={displayName} />
          ) : null}
          <AvatarFallback className="bg-white text-sm font-semibold text-[#0F1419]">
            {getAvatarFallback(displayName)}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-[15px] font-bold text-[#0F1419]">
              {displayName}
            </p>
            <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[11px] font-medium text-[#536471]">
              {roleLabel}
            </span>
          </div>
          <p className="truncate text-[13px] text-[#8B98A5]">@{user.username}</p>
        </div>
      </div>

      {user.bio?.trim() && (
        <p className="mt-3 line-clamp-2 text-[13px] leading-relaxed text-[#536471]">
          {user.bio}
        </p>
      )}

      <div className="mt-3.5 flex items-center justify-between rounded-[12px] bg-white px-3.5 py-2.5 text-[13px]">
        <span className="text-[#8B98A5]">当前圈子</span>
        <button
          type="button"
          onClick={() => navigate("/spaces")}
          className="inline-flex max-w-[140px] items-center gap-0.5 font-medium text-[#0F1419] transition-colors hover:text-[#2563EB]"
        >
          <span className="truncate">{currentSpace?.name || "公共广场"}</span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#8B98A5]" />
        </button>
      </div>

      <button
        type="button"
        onClick={() => navigate("/compose")}
        className="mt-4 flex h-10 w-full items-center justify-center gap-1.5 rounded-full bg-[#0F1419] text-[14px] font-semibold text-white transition-colors hover:bg-[#272C30]"
      >
        <PenLine className="h-4 w-4" />
        发动态
      </button>

      <div className="mt-3.5 flex items-center justify-between border-t border-[#EFF1F3] pt-3 text-[12px] font-medium text-[#536471]">
        <button
          type="button"
          onClick={() => navigate("/spaces")}
          className="inline-flex items-center gap-1 transition-colors hover:text-[#0F1419]"
        >
          <Compass className="h-3.5 w-3.5" />
          发现圈子
        </button>
        <button
          type="button"
          onClick={() => navigate("/leaderboard")}
          className="inline-flex items-center gap-1 transition-colors hover:text-[#0F1419]"
        >
          <Trophy className="h-3.5 w-3.5" />
          活跃榜单
        </button>
      </div>
    </section>
  );
}
