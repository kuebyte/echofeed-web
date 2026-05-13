import type { PostDetailVO, StringID } from "@/types";
import { extractDetailImages, extractDetailVideo } from "./coverStyles";
import { PostMediaGrid } from "./PostMediaGrid";

export interface PostMediaShowcaseProps {
  post: PostDetailVO;
  postId: StringID;
  /** 视频播放达 80% 或播放结束时回调，用于触发完读埋点 */
  onVideoFinishRead?: () => void;
}

/** 详情页媒体展示适配封装：统一复用 V2 自适应媒体网格与原生视频播放器 */
export function PostMediaShowcase({
  post,
  postId,
  onVideoFinishRead,
}: PostMediaShowcaseProps) {
  const { videoUrl, posterUrl, duration } = extractDetailVideo(post);
  const images = extractDetailImages(post);

  return (
    <PostMediaGrid
      postId={postId}
      title={post.title}
      images={images}
      videoUrl={videoUrl}
      videoPoster={posterUrl}
      videoDuration={duration}
      coverBackgroundColor={
        post.post_type === 2 || post.cover_type === 2
          ? post.cover_background_color
          : null
      }
      coverText={post.cover_text || post.summary}
      onVideoFinishRead={onVideoFinishRead}
      className="mt-4"
    />
  );
}
