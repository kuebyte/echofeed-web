import { Skeleton } from "@/components/ui";

export interface FeedSkeletonProps {
  /** 渲染单列时间流骨架条目数，默认 4 条 */
  count?: number;
}

/** V2 单列微博/即刻风时间流加载骨架屏 */
export function FeedSkeleton({ count = 4 }: FeedSkeletonProps) {
  return (
    <div className="divide-y divide-[#EFF1F3]">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="px-5 py-4">
          <div className="flex items-start gap-3">
            <Skeleton className="h-10 w-10 shrink-0 rounded-full bg-[#F2F4F7]" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-28 bg-[#F2F4F7]" />
                <Skeleton className="h-3 w-36 bg-[#F7F8FA]" />
              </div>
              <div className="space-y-2 pt-1">
                <Skeleton className="h-4 w-full bg-[#F2F4F7]" />
                <Skeleton className="h-4 w-11/12 bg-[#F2F4F7]" />
                <Skeleton className="h-4 w-3/5 bg-[#F7F8FA]" />
              </div>
              {index % 2 === 0 && (
                <div className="grid grid-cols-3 gap-1.5 pt-1">
                  <Skeleton className="aspect-square rounded-xl bg-[#F2F4F7]" />
                  <Skeleton className="aspect-square rounded-xl bg-[#F2F4F7]" />
                  <Skeleton className="aspect-square rounded-xl bg-[#F2F4F7]" />
                </div>
              )}
              <div className="flex items-center gap-10 pt-2">
                <Skeleton className="h-4 w-14 bg-[#F7F8FA]" />
                <Skeleton className="h-4 w-14 bg-[#F7F8FA]" />
                <Skeleton className="h-4 w-12 bg-[#F7F8FA]" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
