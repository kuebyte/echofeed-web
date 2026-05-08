import type {
  ContributionRankResult,
  RankFeaturedPostsResult,
  RankRulesResult,
  SpaceRankDetailResult,
  StringID,
} from "@/types";
import { apiGet } from "./http";

/** 查询社区月度贡献排行榜（空间 Top 3 与当前所属空间汇总） */
export function getContributionRank(
  params: { month?: string; spaceId?: StringID } = {},
): Promise<ContributionRankResult> {
  return apiGet<ContributionRankResult>(
    "/api/v1/community/contribution-rank",
    { month: params.month },
    { spaceId: params.spaceId },
  );
}

/** 查询指定空间的当月贡献成员明细 */
export function getSpaceRankDetail(params: {
  space_id: StringID;
  month?: string;
  cursor?: string;
  size?: number;
}): Promise<SpaceRankDetailResult> {
  return apiGet<SpaceRankDetailResult>(
    "/api/v1/community/contribution-rank/space-detail",
    {
      space_id: params.space_id,
      month: params.month,
      cursor: params.cursor,
      size: params.size,
    },
  );
}

/** 查询指定空间当月精选帖子列表 */
export function getRankFeaturedPosts(params: {
  space_id: StringID;
  month?: string;
  cursor?: string;
  size?: number;
}): Promise<RankFeaturedPostsResult> {
  return apiGet<RankFeaturedPostsResult>(
    "/api/v1/community/contribution-rank/featured-posts",
    {
      space_id: params.space_id,
      month: params.month,
      cursor: params.cursor,
      size: params.size,
    },
  );
}

/** 查询社区贡献积分规则说明 */
export function getRankRules(): Promise<RankRulesResult> {
  return apiGet<RankRulesResult>("/api/v1/community/contribution-rank/rules");
}
