import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { queryClient } from "@/lib/queryClient";
import { useAuthStore } from "@/stores";
import { TooltipProvider } from "@/components/ui";
import { AppShell } from "@/components/layout/AppShell";
import { FeedPage } from "@/pages/FeedPage";
import { PostDetailPage } from "@/pages/PostDetailPage";
import { ComposerPage } from "@/pages/ComposerPage";
import { LeaderboardSpacesPage } from "@/pages/LeaderboardSpacesPage";
import { ProfileInboxPage } from "@/pages/ProfileInboxPage";

/** EchoFeed 前端根应用：挂载 QueryClient、会话校准、全量 5 屏路由与全局 Toast */
export function App() {
  const hydrateSession = useAuthStore((s) => s.hydrateSession);

  // 应用启动时向 account-service 校验本地持久化令牌并同步最新用户资料
  useEffect(() => {
    void hydrateSession();
  }, [hydrateSession]);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={250}>
        <BrowserRouter>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<FeedPage scene="discover" />} />
              <Route path="/featured" element={<FeedPage scene="featured" />} />
              <Route path="/posts/:id" element={<PostDetailPage />} />
              <Route path="/compose" element={<ComposerPage />} />
              <Route path="/compose/:id" element={<ComposerPage />} />
              <Route
                path="/leaderboard"
                element={<LeaderboardSpacesPage initialSection="leaderboard" />}
              />
              <Route
                path="/spaces"
                element={<LeaderboardSpacesPage initialSection="spaces" />}
              />
              <Route
                path="/profile"
                element={<ProfileInboxPage initialTab="profile" />}
              />
              <Route
                path="/reminders"
                element={<ProfileInboxPage initialTab="reminders" />}
              />
              <Route
                path="/clues"
                element={<ProfileInboxPage initialTab="clues" />}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
        <Toaster position="top-center" richColors closeButton />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
