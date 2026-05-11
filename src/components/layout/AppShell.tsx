import { useEffect } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Bell,
  Home,
  Inbox,
  LogIn,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Sparkles,
  User,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  getEntry,
  getUnreadReminderCount,
  listSpaces,
  recordEntryClick,
} from "@/api";
import { queryClient, queryKeys } from "@/lib/queryClient";
import { cn, getAvatarFallback } from "@/lib/utils";
import { useAuthStore, useSpaceStore } from "@/stores";
import { AuthModal } from "@/components/auth/AuthModal";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui";

/** EchoFeed V2 极简声波气泡品牌图标 */
function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn("h-7 w-7 shrink-0", className)}
    >
      {/* 主深炭黑圆角气泡 */}
      <path
        d="M16 3C8.82 3 3 8.27 3 14.78C3 18.02 4.44 20.95 6.78 23.08L5.42 28.05C5.28 28.56 5.79 29 6.27 28.77L11.46 26.25C12.9 26.58 14.42 26.76 16 26.76C23.18 26.76 29 21.49 29 14.98C29 8.47 23.18 3 16 3Z"
        fill="#0F1419"
      />
      {/* 蓝色外环回声装饰点 */}
      <circle cx="24.5" cy="23.5" r="3.5" fill="#2563EB" />
      {/* 气泡内三段声波柱 */}
      <rect x="10.2" y="12.2" width="2.4" height="5.4" rx="1.2" fill="#FFFFFF" />
      <rect x="14.8" y="9.5" width="2.4" height="10.8" rx="1.2" fill="#FFFFFF" />
      <rect x="19.4" y="11.6" width="2.4" height="6.6" rx="1.2" fill="#FFFFFF" />
    </svg>
  );
}

interface NavItemConfig {
  label: string;
  to: string;
  icon: typeof Home;
  badgeCount?: number;
  showDot?: boolean;
}

/**
 * EchoFeed V2 极简居中三栏骨架：
 * - 桌面端彻底移除重复顶栏，采用 mx-auto max-w-[1200px] 居中布局 + 210px 左侧极简导航栏
 * - 中间时间流与右侧发现栏由各页面自身承接，消除多余层级
 * - 移动端保留简洁顶部品牌条与底部 5-Tab 导航栏
 */
export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();

  const { user, isAuthenticated, openAuthModal, logout } = useAuthStore();
  const { currentSpaceId, setSpaces } = useSpaceStore();

  // 预拉取公开空间列表并同步至 spaceStore，供时间流右侧发现栏及圈子页共享
  const spacesQuery = useQuery({
    queryKey: queryKeys.spaces({ page: 1, page_size: 50 }),
    queryFn: () => listSpaces({ page: 1, page_size: 50 }),
    staleTime: 2 * 60 * 1000,
  });

  useEffect(() => {
    if (spacesQuery.data?.items) {
      setSpaces(spacesQuery.data.items);
    }
  }, [setSpaces, spacesQuery.data]);

  // 查询社区入口开关与“新内容”红点态（支持游客与登录态）
  const entryQuery = useQuery({
    queryKey: queryKeys.entry(currentSpaceId),
    queryFn: () => getEntry(),
    staleTime: 60 * 1000,
  });

  // 登录态轮询互动消息未读数（每 60 秒或窗口聚焦刷新）
  const unreadQuery = useQuery({
    queryKey: queryKeys.unreadCount("discover"),
    queryFn: () => getUnreadReminderCount("discover"),
    enabled: isAuthenticated,
    refetchInterval: 60 * 1000,
    refetchOnWindowFocus: true,
  });

  const unreadCount = isAuthenticated ? (unreadQuery.data?.unreadCount ?? 0) : 0;
  const showNewEntryDot = Boolean(entryQuery.data?.show_new_tag);

  const isDiscoverActive = location.pathname === "/";
  const isFeaturedActive = location.pathname.startsWith("/featured");

  const primaryNavItems: NavItemConfig[] = [
    { label: "推荐", to: "/", icon: Home, showDot: showNewEntryDot },
    { label: "精选", to: "/featured", icon: Sparkles },
    { label: "圈子", to: "/spaces", icon: Users },
    { label: "榜单", to: "/leaderboard", icon: BarChart3 },
    {
      label: "消息",
      to: "/reminders",
      icon: MessageCircle,
      badgeCount: unreadCount,
    },
    { label: "投稿", to: "/clues", icon: Inbox },
    { label: "我的", to: "/profile", icon: User },
  ];

  const isRouteActive = (to: string) => {
    if (to === "/") {
      return location.pathname === "/";
    }
    return location.pathname === to || location.pathname.startsWith(`${to}/`);
  };

  const handleNavClick = (to: string) => {
    if (to === "/" && showNewEntryDot && isAuthenticated) {
      void recordEntryClick()
        .then(() => {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.entry(currentSpaceId),
          });
        })
        .catch(() => {});
    }
  };

  const handleComposeClick = () => {
    if (!isAuthenticated) {
      openAuthModal({
        tab: "login",
        reason: "登录后即可发动态、参与讨论与加入圈子",
      });
      return;
    }
    navigate("/compose");
  };

  const handleLogout = async () => {
    await logout();
    void queryClient.invalidateQueries();
    toast.success("已安全退出登录");
  };

  const displayName = user?.nickname || user?.username || "访客";

  return (
    <div className="min-h-screen bg-white text-[#0F1419]">
      {/* 移动端极简顶栏（仅 < lg 显示；桌面端彻底移除冗余顶栏） */}
      <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between border-b border-[#EFF1F3] bg-white/95 px-4 backdrop-blur-md lg:hidden">
        <Link
          to="/"
          onClick={() => handleNavClick("/")}
          className="flex items-center gap-2 focus:outline-none"
          aria-label="EchoFeed 首页"
        >
          <BrandMark className="h-6 w-6" />
          <span className="text-[17px] font-bold tracking-tight text-[#0F1419]">
            EchoFeed
          </span>
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate("/reminders")}
            aria-label="互动消息"
            className="relative flex h-9 w-9 items-center justify-center rounded-full text-[#536471] transition-colors hover:bg-[#F7F8FA] hover:text-[#0F1419]"
          >
            <Bell className="h-[19px] w-[19px]" />
            {unreadCount > 0 && (
              <span className="absolute right-1 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#F43F5E] px-1 text-[10px] font-semibold leading-none text-white tabular-nums">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>

          {isAuthenticated && user ? (
            <Link
              to="/profile"
              className="flex items-center rounded-full focus:outline-none"
              aria-label="个人主页"
            >
              <Avatar className="h-8 w-8 border border-[#EFF1F3]">
                {user.avatar_url ? (
                  <AvatarImage src={user.avatar_url} alt={displayName} />
                ) : null}
                <AvatarFallback className="bg-[#F2F4F7] text-xs font-semibold text-[#0F1419]">
                  {getAvatarFallback(displayName)}
                </AvatarFallback>
              </Avatar>
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal({ tab: "login" })}
              className="inline-flex h-8 items-center rounded-full bg-[#0F1419] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#272C30]"
            >
              登录
            </button>
          )}
        </div>
      </header>

      {/* 居中对齐的现代微博 / 即刻风主骨架（max-w-[1200px]） */}
      <div className="mx-auto flex min-h-screen w-full max-w-[1200px]">
        {/* 左侧固定极简导航栏（210px，仅 lg+ 显示） */}
        <aside
          aria-label="主导航栏"
          className="sticky top-0 hidden h-screen w-[210px] shrink-0 flex-col justify-between bg-white px-4 py-5 lg:flex"
        >
          <div className="space-y-6">
            {/* 顶部品牌标识 */}
            <Link
              to="/"
              onClick={() => handleNavClick("/")}
              className="inline-flex items-center gap-2.5 px-2.5 focus:outline-none"
            >
              <BrandMark className="h-7 w-7" />
              <span className="text-[19px] font-bold tracking-tight text-[#0F1419]">
                EchoFeed
              </span>
            </Link>

            {/* 纵向极简图标导航 */}
            <nav className="space-y-1" aria-label="主导航">
              {primaryNavItems.map((item) => {
                const Icon = item.icon;
                const active = isRouteActive(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => handleNavClick(item.to)}
                    className={cn(
                      "group flex items-center justify-between rounded-full px-3 py-2.5 text-[15.5px] transition-colors",
                      active
                        ? "bg-[#F7F8FA] font-bold text-[#0F1419]"
                        : "font-medium text-[#536471] hover:bg-[#F7F8FA] hover:text-[#0F1419]",
                    )}
                  >
                    <span className="flex items-center gap-3.5">
                      <span className="relative flex items-center justify-center">
                        <Icon
                          className={cn(
                            "h-[20px] w-[20px] shrink-0 transition-colors",
                            active
                              ? "stroke-[2.3] text-[#0F1419]"
                              : "stroke-[1.85] text-[#536471] group-hover:text-[#0F1419]",
                          )}
                        />
                        {item.showDot && (
                          <span
                            className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#F43F5E] ring-2 ring-white"
                            title="发现新内容"
                          />
                        )}
                      </span>
                      <span>{item.label}</span>
                    </span>

                    {item.badgeCount && item.badgeCount > 0 ? (
                      <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#F43F5E] px-1.5 text-[11px] font-semibold leading-none text-white tabular-nums">
                        {item.badgeCount > 99 ? "99+" : item.badgeCount}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>

            {/* 深炭黑圆角胶囊主操作按钮 */}
            <div className="px-1 pt-1">
              <button
                type="button"
                onClick={handleComposeClick}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#0F1419] text-[15px] font-semibold text-white transition-colors hover:bg-[#272C30] active:scale-[0.99]"
              >
                <span>发动态</span>
              </button>
            </div>
          </div>

          {/* 底部当前登录用户信息 / 未登录清爽登录入口 */}
          <div className="pt-4">
            {isAuthenticated && user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-2.5 rounded-full p-2 text-left transition-colors hover:bg-[#F7F8FA] focus:outline-none"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar className="h-9 w-9 shrink-0 border border-[#EFF1F3]">
                        {user.avatar_url ? (
                          <AvatarImage src={user.avatar_url} alt={displayName} />
                        ) : null}
                        <AvatarFallback className="bg-[#F2F4F7] text-xs font-semibold text-[#0F1419]">
                          {getAvatarFallback(displayName)}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-[13.5px] font-semibold leading-tight text-[#0F1419]">
                          {displayName}
                        </p>
                        <p className="mt-0.5 truncate text-[12px] leading-tight text-[#8B98A5]">
                          @{user.username}
                        </p>
                      </div>
                    </div>
                    <MoreHorizontal className="h-4 w-4 shrink-0 text-[#8B98A5]" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  side="top"
                  sideOffset={8}
                  className="w-48 rounded-2xl border-[#EFF1F3] shadow-lg"
                >
                  <DropdownMenuLabel className="font-normal">
                    <p className="truncate text-sm font-semibold text-[#0F1419]">
                      {displayName}
                    </p>
                    <p className="truncate text-xs text-[#8B98A5]">
                      @{user.username}
                    </p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator className="bg-[#EFF1F3]" />
                  <DropdownMenuItem onClick={() => navigate("/profile")}>
                    <User className="h-4 w-4" />
                    个人主页
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate("/reminders")}>
                    <MessageCircle className="h-4 w-4" />
                    互动消息
                    {unreadCount > 0 && (
                      <span className="ml-auto rounded-full bg-[#F43F5E] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        {unreadCount > 99 ? "99+" : unreadCount}
                      </span>
                    )}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator className="bg-[#EFF1F3]" />
                  <DropdownMenuItem
                    onClick={handleLogout}
                    className="text-[#F43F5E] focus:bg-[#FFF1F2] focus:text-[#F43F5E]"
                  >
                    <LogOut className="h-4 w-4" />
                    退出登录
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal({ tab: "login" })}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-full border border-[#EFF1F3] bg-[#F7F8FA] text-[14px] font-semibold text-[#0F1419] transition-colors hover:bg-[#EFF1F3]"
              >
                <LogIn className="h-4 w-4 text-[#536471]" />
                <span>登录 / 注册</span>
              </button>
            )}
          </div>
        </aside>

        {/* 中间与右侧内容区域（全站 5 屏统一由各页面承接居中主栏与右侧轻辅栏） */}
        <main className="min-w-0 flex-1 pb-20 lg:pb-0">
          <Outlet />
        </main>
      </div>

      {/* 移动端底部 5-Tab 导航栏（仅 < lg 显示） */}
      <nav
        aria-label="移动端导航"
        className="fixed inset-x-0 bottom-0 z-40 grid h-[58px] grid-cols-5 border-t border-[#EFF1F3] bg-white/95 px-1 backdrop-blur-md lg:hidden"
      >
        <Link
          to="/"
          onClick={() => handleNavClick("/")}
          className={cn(
            "flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
            isDiscoverActive ? "text-[#0F1419] font-semibold" : "text-[#8B98A5]",
          )}
        >
          <Home className="h-[19px] w-[19px]" />
          <span>推荐</span>
        </Link>

        <Link
          to="/featured"
          className={cn(
            "flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
            isFeaturedActive ? "text-[#0F1419] font-semibold" : "text-[#8B98A5]",
          )}
        >
          <Sparkles className="h-[19px] w-[19px]" />
          <span>精选</span>
        </Link>

        <button
          type="button"
          onClick={handleComposeClick}
          aria-label="发动态"
          className="flex flex-col items-center justify-center"
        >
          <span className="flex h-9 w-11 items-center justify-center rounded-full bg-[#0F1419] text-white transition-colors hover:bg-[#272C30]">
            <Plus className="h-5 w-5" />
          </span>
        </button>

        <Link
          to="/spaces"
          className={cn(
            "flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
            isRouteActive("/spaces") || isRouteActive("/leaderboard")
              ? "text-[#0F1419] font-semibold"
              : "text-[#8B98A5]",
          )}
        >
          <Users className="h-[19px] w-[19px]" />
          <span>圈子</span>
        </Link>

        <Link
          to="/profile"
          className={cn(
            "relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium",
            isRouteActive("/profile") ||
              isRouteActive("/reminders") ||
              isRouteActive("/clues")
              ? "text-[#0F1419] font-semibold"
              : "text-[#8B98A5]",
          )}
        >
          <span className="relative">
            <User className="h-[19px] w-[19px]" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-[#F43F5E]" />
            )}
          </span>
          <span>我的</span>
        </Link>
      </nav>

      {/* 全局纯净登录/注册弹窗 */}
      <AuthModal />
    </div>
  );
}
