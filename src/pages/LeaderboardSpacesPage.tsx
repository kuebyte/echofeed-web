import { useEffect } from "react";
import {
  LeaderboardSection,
  SpacesDirectorySection,
} from "@/components/spaces";

export interface LeaderboardSpacesPageProps {
  /** 初始聚焦区块：leaderboard 贡献榜 / spaces 空间圈子广场 */
  initialSection?: "leaderboard" | "spaces";
}

/** Screen 4：月度贡献榜与空间圈子广场（V2 纯白通栏 + #EFF1F3 极细分割线布局） */
export function LeaderboardSpacesPage({
  initialSection = "leaderboard",
}: LeaderboardSpacesPageProps) {
  // 根据路由 initialSection 自动定位至对应区块
  useEffect(() => {
    const targetId =
      initialSection === "spaces" ? "section-spaces" : "section-leaderboard";
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({
        behavior: initialSection === "spaces" ? "smooth" : "auto",
        block: "start",
      });
    }
  }, [initialSection]);

  return (
    <div className="mx-auto min-h-screen w-full max-w-[960px] bg-white lg:border-x lg:border-[#EFF1F3]">
      {/* 上半区：社区月度贡献榜 */}
      <LeaderboardSection highlighted={initialSection === "leaderboard"} />

      {/* 极细区块分割线 */}
      <div className="border-t border-[#EFF1F3]" />

      {/* 下半区：发现更多空间 / 圈子 */}
      <SpacesDirectorySection highlighted={initialSection === "spaces"} />
    </div>
  );
}

export default LeaderboardSpacesPage;
