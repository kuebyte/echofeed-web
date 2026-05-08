import type { StringID } from "./common";
import type { PostDetailVO } from "./community";

/** 排名前列的空间摘要（对齐 community-post RankedSpaceVO） */
export interface RankedSpaceItem {
  rank: number;
  space_id: StringID;
  space_name: string;
  score: number;
  creator_count: number;
}

/** 当前用户所属空间摘要（对齐 MySpaceRankVO） */
export interface MySpaceRank {
  space_id: StringID;
  space_name: string;
  score: number;
}

/** GET /api/v1/community/contribution-rank 响应体 */
export interface ContributionRankResult {
  status: string;
  month: string;
  months: string[];
  published_at: string | null;
  revised: boolean;
  top_spaces: RankedSpaceItem[];
  my_space: MySpaceRank | null;
  no_space: boolean;
}

/** 空间内贡献创作者条目（对齐 CreatorScoreItemVO） */
export interface ContributorItem {
  rank: number;
  creator_id: StringID;
  creator_name: string;
  score: number;
}

/** GET /api/v1/community/contribution-rank/space-detail 响应体 */
export interface SpaceRankDetailResult {
  status: string;
  space_id: StringID;
  space_name: string;
  month: string;
  score: number;
  featured_post_count: number;
  creator_total: number;
  creators: ContributorItem[];
  next_cursor: string | null;
}

/** GET /api/v1/community/contribution-rank/featured-posts 响应体 */
export interface RankFeaturedPostsResult {
  space_name: string;
  total: number;
  list: PostDetailVO[];
  next_cursor: string | null;
}

/** 积分规则单项 */
export interface RankRuleItem {
  content_type: string;
  base_points: number;
  featured_points: number;
}

/** GET /api/v1/community/contribution-rank/rules 响应体 */
export interface RankRulesResult {
  items: RankRuleItem[];
  months: string[];
}
