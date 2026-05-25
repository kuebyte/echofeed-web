import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  ApiError,
  getUnreadReminderCount,
  markAllRemindersRead,
} from "@/api";
import { queryClient, queryKeys } from "@/lib/queryClient";
import { cn, getAvatarFallback } from "@/lib/utils";
import { useAuthStore } from "@/stores";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui";
import {
  ClueBoxCard,
  ProfileCard,
  QuickAccountCard,
  RemindersPanel,
} from "@/components/profile";

export interface ProfileInboxPageProps {
  /** 初始聚焦 Tab：reminders 互动消息 / profile 个人资料 / clues 投稿线索 */
  initialTab?: "profile" | "reminders" | "clues";
}

type InboxTabKey = NonNullable<ProfileInboxPageProps["initialTab"]>;

const WORKSPACE_TABS: Array<{
  key: InboxTabKey;
  label: string;
  path: string;
}> = [
  { key: "reminders", label: "互动消息", path: "/reminders" },
  { key: "profile", label: "个人资料", path: "/profile" },
  { key: "clues", label: "投稿线索", path: "/clues" },
];

/** Screen 5：V2 清爽单栏 Tab 视图（居中 680px 纯白主栏 + 右侧 280px #F7F8FA 柔和辅栏） */
export function ProfileInboxPage({
  initialTab = "reminders",
}: ProfileInboxPageProps) {
  const navigate = useNavigate();
  const { user, isAuthenticated, logout } = useAuthStore();

  const [activeTab, setActiveTab] = useState<InboxTabKey>(initialTab);
  const [markingAll, setMarkingAll] = useState(false);
  const [readAllVersion, setReadAllVersion] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);

  // 路由切换（/reminders、/profile、/clues）时自动同步激活 Tab
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  // 实时同步未读数，用于在「互动消息 (N)」Tab 上展示精确计数
  const unreadQuery = useQuery({
    queryKey: queryKeys.unreadCount("discover"),
    queryFn: () => getUnreadReminderCount("discover"),
    enabled: isAuthenticated,
    staleTime: 20 * 1000,
  });

  const unreadCount = isAuthenticated
    ? (unreadQuery.data?.unreadCount ?? 0)
    : 0;

  const handleSelectTab = (tab: InboxTabKey, path: string) => {
    setActiveTab(tab);
    navigate(path);
  };

  const handleMarkAllRead = async () => {
    if (!isAuthenticated || unreadCount === 0 || markingAll) {
      return;
    }
    setMarkingAll(true);
    try {
      await markAllRemindersRead("discover");
      setReadAllVersion((v) => v + 1);
      void queryClient.invalidateQueries({
        queryKey: queryKeys.reminders("discover"),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.unreadCount("discover"),
      });
      toast.success("已将全部互动消息标为已读");
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "操作失败，请稍后重试";
      toast.error(msg);
    } finally {
      setMarkingAll(false);
    }
  };

  const handleQuickLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      void queryClient.invalidateQueries();
      toast.success("已安全退出登录");
    } finally {
      setLoggingOut(false);
    }
  };

  const displayName = user?.nickname || user?.username || "";

  return (
    <div className="mx-auto flex w-full max-w-[990px] items-start justify-center gap-5 xl:gap-7">
      {/* 居中主栏（max-w-[680px]，纯白画布 + 1px #EFF1F3 极细分割线） */}
      <div className="flex min-h-[calc(100vh-4rem)] w-full max-w-[680px] min-w-0 flex-1 flex-col bg-white lg:min-h-screen lg:border-x lg:border-[#EFF1F3]">
        {/* 顶栏极简下划线 Tab + 右上角「全部已读」（移动端避让 AppShell 52px 顶栏） */}
        <header className="sticky top-[52px] z-20 flex items-center justify-between border-b border-[#EFF1F3] bg-white/95 px-5 backdrop-blur lg:top-0">
          <div
            role="tablist"
            aria-label="个人与消息视图切换"
            className="flex items-center gap-6"
          >
            {WORKSPACE_TABS.map((tab) => {
              const active = activeTab === tab.key;
              const badgeSuffix =
                tab.key === "reminders" && unreadCount > 0
                  ? ` (${unreadCount > 99 ? "99+" : unreadCount})`
                  : "";
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectTab(tab.key, tab.path)}
                  className={cn(
                    "relative py-3.5 text-[15px] transition-colors focus:outline-none",
                    active
                      ? "font-bold text-[#0F1419]"
                      : "font-medium text-[#536471] hover:text-[#0F1419]",
                  )}
                >
                  <span>
                    {tab.label}
                    {badgeSuffix && (
                      <span className="tabular-nums">{badgeSuffix}</span>
                    )}
                  </span>
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[#2563EB]" />
                  )}
                </button>
              );
            })}
          </div>

          {activeTab === "reminders" && isAuthenticated && (
            <button
              type="button"
              disabled={markingAll || unreadCount === 0}
              onClick={() => void handleMarkAllRead()}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-[#2563EB] transition-colors hover:text-[#1D4ED8] disabled:cursor-not-allowed disabled:text-[#8B98A5]"
            >
              {markingAll && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              全部已读
            </button>
          )}
        </header>

        {/* 主栏内容视图 */}
        <div className="flex-1">
          {activeTab === "reminders" ? (
            <RemindersPanel embedded readAllVersion={readAllVersion} />
          ) : activeTab === "profile" ? (
            <ProfileCard />
          ) : (
            <ClueBoxCard />
          )}
        </div>

        {/* 互动消息 Tab 底部紧凑个人条（对齐 V2 Screen 3 左侧底部个人概览） */}
        {activeTab === "reminders" && isAuthenticated && user && (
          <footer className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[#EFF1F3] bg-white px-5 py-4">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar className="h-10 w-10 shrink-0 border border-[#EFF1F3]">
                {user.avatar_url ? (
                  <AvatarImage src={user.avatar_url} alt={displayName} />
                ) : null}
                <AvatarFallback className="bg-[#F7F8FA] text-xs font-semibold text-[#0F1419]">
                  {getAvatarFallback(displayName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-[14px] font-bold text-[#0F1419]">
                    {displayName}
                  </span>
                  <span className="truncate text-[13px] text-[#8B98A5]">
                    @{user.username}
                  </span>
                </div>
                <p className="truncate text-[12px] text-[#536471]">
                  {user.bio?.trim() || "完善个人简介，让更多人认识你"}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => handleSelectTab("profile", "/profile")}
                className="h-8 rounded-full border border-[#E5E7EB] bg-white px-3.5 text-[12px] font-medium text-[#0F1419] transition-colors hover:bg-[#F7F8FA]"
              >
                编辑资料
              </button>
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void handleQuickLogout()}
                className="h-8 rounded-full border border-[#E5E7EB] bg-white px-3.5 text-[12px] font-medium text-[#536471] transition-colors hover:border-rose-200 hover:bg-rose-50/70 hover:text-[#F43F5E] disabled:opacity-50"
              >
                {loggingOut ? "退出中..." : "退出登录"}
              </button>
            </div>
          </footer>
        )}
      </div>

      {/* 右侧轻辅栏（桌面端柔和无边框 #F7F8FA 面板） */}
      <aside className="sticky top-6 hidden w-[260px] shrink-0 space-y-4 py-4 lg:block xl:w-[280px]">
        <QuickAccountCard />

        {/* 轻盈快捷入口卡 */}
        {activeTab !== "clues" && (
          <button
            type="button"
            onClick={() => handleSelectTab("clues", "/clues")}
            className="flex w-full items-center justify-between rounded-[16px] bg-[#F7F8FA] px-4 py-3.5 text-left text-[13px] font-medium text-[#536471] transition-colors hover:bg-[#EFF1F3]/80 hover:text-[#0F1419]"
          >
            <span>有好内容或选题？投递社区线索</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#8B98A5]" />
          </button>
        )}
      </aside>
    </div>
  );
}

export default ProfileInboxPage;
