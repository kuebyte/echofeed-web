import { type FormEvent, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  LogOut,
  MapPin,
  UserCircle2,
} from "lucide-react";
import { toast } from "sonner";
import { ApiError, getMe, updateMe, uploadFile } from "@/api";
import { queryClient, queryKeys } from "@/lib/queryClient";
import { getAvatarFallback, getRoleLabel } from "@/lib/utils";
import { useAuthStore, useSpaceStore } from "@/stores";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Input,
  Label,
  Skeleton,
  Textarea,
} from "@/components/ui";

export interface ProfileCardProps {
  /** 保留可选属性兼容外部引用 */
  highlighted?: boolean;
}

/** Screen 5 Tab 2：个人资料（大圆头像悬浮更换直传 MinIO、昵称/简介极简编辑、保存资料与退出登录） */
export function ProfileCard(_props: ProfileCardProps) {
  const { user, isAuthenticated, setUser, logout, openAuthModal } =
    useAuthStore();
  const spaces = useSpaceStore((s) => s.spaces);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const [nickname, setNickname] = useState(user?.nickname ?? "");
  const [bio, setBio] = useState(user?.bio ?? "");
  const [avatarUrl, setAvatarUrl] = useState(user?.avatar_url ?? "");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarProgress, setAvatarProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  // 拉取最新完整个人资料
  const meQuery = useQuery({
    queryKey: queryKeys.me,
    queryFn: () => getMe(),
    enabled: isAuthenticated,
    staleTime: 60 * 1000,
  });

  const activeUser = meQuery.data ?? user;

  // 资料拉取成功或账号切换时同步表单状态
  useEffect(() => {
    if (!activeUser) {
      return;
    }
    setNickname(activeUser.nickname ?? "");
    setBio(activeUser.bio ?? "");
    setAvatarUrl(activeUser.avatar_url ?? "");
  }, [
    activeUser?.user_id,
    activeUser?.nickname,
    activeUser?.bio,
    activeUser?.avatar_url,
  ]);

  useEffect(() => {
    if (meQuery.data) {
      setUser(meQuery.data);
    }
  }, [meQuery.data, setUser]);

  const primarySpaceName =
    spaces.find((s) => s.space_id === activeUser?.primary_space_id)?.name ||
    (activeUser?.primary_space_id
      ? `空间 #${activeUser.primary_space_id}`
      : "公共广场");

  const handleAvatarFileSelect = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("请选择 JPG、PNG 或 WebP 格式的图片作为头像");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error("头像图片不能超过 10MB");
      return;
    }

    setUploadingAvatar(true);
    setAvatarProgress(8);
    try {
      const res = await uploadFile(file, "community_avatar", {
        onProgress: ({ percent }) => {
          setAvatarProgress(Math.max(percent, 10));
        },
      });
      setAvatarUrl(res.public_url);
      toast.success("新头像已上传就绪，点击「保存资料」即可生效");
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "头像上传失败";
      toast.error(`头像上传失败：${msg}`);
    } finally {
      setUploadingAvatar(false);
      setAvatarProgress(0);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated || !activeUser) {
      openAuthModal({ tab: "login", reason: "登录后即可编辑个人资料" });
      return;
    }
    const trimmedNickname = nickname.trim();
    const trimmedBio = bio.trim();

    if (!trimmedNickname) {
      toast.error("昵称不能为空");
      return;
    }
    if (trimmedNickname.length > 64) {
      toast.error("昵称不能超过 64 个字符");
      return;
    }
    if (trimmedBio.length > 256) {
      toast.error("个人简介不能超过 256 个字符");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateMe({
        nickname: trimmedNickname,
        bio: trimmedBio,
        avatar_url: avatarUrl || undefined,
      });
      setUser(updated);
      void queryClient.invalidateQueries({ queryKey: queryKeys.me });
      toast.success("个人资料已保存更新");
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "保存失败，请稍后重试";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      void queryClient.invalidateQueries();
      toast.success("已安全退出登录");
    } finally {
      setLoggingOut(false);
    }
  };

  const handleCopyUserId = async () => {
    if (!activeUser?.user_id) {
      return;
    }
    try {
      await navigator.clipboard.writeText(activeUser.user_id);
      setCopiedId(true);
      toast.success("账号 ID 已复制");
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      toast.info(`账号 ID：${activeUser.user_id}`);
    }
  };

  const hasUnsavedAvatar =
    Boolean(avatarUrl) && avatarUrl !== (activeUser?.avatar_url ?? "");

  // 未登录态：清爽引导视图
  if (!isAuthenticated || !activeUser) {
    return (
      <section className="flex flex-col items-center justify-center bg-white px-6 py-20 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#F7F8FA] text-[#8B98A5]">
          <UserCircle2 className="h-8 w-8 stroke-[1.5]" />
        </div>
        <h3 className="mt-4 text-[16px] font-semibold text-[#0F1419]">
          登录管理个人资料
        </h3>
        <p className="mt-1.5 max-w-[280px] text-[13px] leading-relaxed text-[#536471]">
          登录后可上传个人头像、编辑展示昵称与简介，并查看所属主空间信息。
        </p>
        <button
          type="button"
          onClick={() =>
            openAuthModal({
              tab: "login",
              reason: "登录后即可管理个人资料",
            })
          }
          className="mt-5 inline-flex h-10 items-center justify-center rounded-full bg-[#0F1419] px-6 text-[14px] font-semibold text-white transition-colors hover:bg-[#272C30]"
        >
          登录 / 注册
        </button>
      </section>
    );
  }

  if (meQuery.isLoading && !user) {
    return (
      <section className="space-y-5 bg-white p-6">
        <div className="flex items-center gap-4">
          <Skeleton className="h-20 w-20 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-48" />
          </div>
        </div>
        <Skeleton className="h-10 w-full rounded-[10px]" />
        <Skeleton className="h-24 w-full rounded-[10px]" />
      </section>
    );
  }

  const displayName = activeUser.nickname || activeUser.username;

  return (
    <section className="bg-white">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            void handleAvatarFileSelect(file);
            e.target.value = "";
          }
        }}
      />

      {/* 优雅个人主页头部：大圆形头像 + 悬浮更换 + 昵称 / @username / 主空间 / 角色轻徽章 */}
      <div className="border-b border-[#EFF1F3] px-5 py-6 sm:px-6">
        <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-5">
          <div className="relative shrink-0">
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              className="group relative block rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              title="点击更换头像"
            >
              <Avatar className="h-20 w-20 border border-[#EFF1F3] sm:h-24 sm:w-24">
                {avatarUrl ? (
                  <AvatarImage src={avatarUrl} alt={displayName} />
                ) : null}
                <AvatarFallback className="bg-[#F7F8FA] text-2xl font-bold text-[#0F1419]">
                  {getAvatarFallback(displayName)}
                </AvatarFallback>
              </Avatar>

              {/* 悬浮更换头像蒙层 */}
              <span className="absolute inset-0 flex flex-col items-center justify-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100">
                <Camera className="h-5 w-5" />
                <span className="mt-0.5 text-[11px] font-medium">更换头像</span>
              </span>

              {/* 上传进度遮罩 */}
              {uploadingAvatar && (
                <span className="absolute inset-0 flex flex-col items-center justify-center rounded-full bg-black/55 text-white">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span className="mt-0.5 text-[11px] font-semibold tabular-nums">
                    {avatarProgress}%
                  </span>
                </span>
              )}
            </button>
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[20px] font-bold tracking-tight text-[#0F1419]">
                {displayName}
              </h2>
              <span className="inline-flex items-center rounded-full bg-[#F7F8FA] px-2.5 py-0.5 text-[12px] font-medium text-[#536471]">
                {getRoleLabel(activeUser.role)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#536471]">
              <span>@{activeUser.username}</span>
              <span className="inline-flex items-center gap-1 text-[#536471]">
                <MapPin className="h-3.5 w-3.5 text-[#8B98A5]" />
                {primarySpaceName}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyUserId()}
                className="inline-flex items-center gap-1 font-mono text-[12px] text-[#8B98A5] transition-colors hover:text-[#0F1419]"
                title="点击复制完整账号 ID"
              >
                <span>ID {activeUser.user_id}</span>
                {copiedId ? (
                  <Check className="h-3 w-3 text-[#10B981]" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-0.5">
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[#2563EB] transition-colors hover:text-[#1D4ED8] disabled:opacity-50"
              >
                <Camera className="h-3.5 w-3.5" />
                更换头像
              </button>
              {hasUnsavedAvatar && (
                <span className="text-[12px] font-medium text-[#10B981]">
                  新头像已就绪，点击「保存资料」生效
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 下方极简资料编辑表单 */}
      <form onSubmit={handleSaveProfile} className="space-y-5 px-5 py-6 sm:px-6">
        <div className="space-y-1.5">
          <Label
            htmlFor="profile-nickname"
            className="text-[13px] font-medium text-[#536471]"
          >
            昵称
          </Label>
          <Input
            id="profile-nickname"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={64}
            placeholder="输入你的展示昵称"
            disabled={saving}
            className="h-10 rounded-[10px] border-[#E5E7EB] bg-white text-[14px] text-[#0F1419] focus-visible:border-[#2563EB] focus-visible:ring-[#2563EB]/15"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label
              htmlFor="profile-bio"
              className="text-[13px] font-medium text-[#536471]"
            >
              个人简介
            </Label>
            <span className="text-[12px] text-[#8B98A5] tabular-nums">
              {bio.length}/256
            </span>
          </div>
          <Textarea
            id="profile-bio"
            rows={4}
            maxLength={256}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="介绍一下你的日常、兴趣或最近在关注的事..."
            disabled={saving}
            className="resize-none rounded-[10px] border-[#E5E7EB] bg-white text-[14px] leading-relaxed text-[#0F1419] focus-visible:border-[#2563EB] focus-visible:ring-[#2563EB]/15"
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-[13px] font-medium text-[#536471]">
            绑定邮箱
          </Label>
          <div className="flex h-10 items-center justify-between rounded-[10px] bg-[#F7F8FA] px-3.5 text-[14px]">
            <span
              className={
                activeUser.email
                  ? "truncate text-[#0F1419]"
                  : "text-[13px] text-[#8B98A5]"
              }
            >
              {activeUser.email || "暂未绑定邮箱"}
            </span>
            {activeUser.email && (
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[#10B981]"
                aria-label="已绑定"
              />
            )}
          </div>
        </div>

        {/* 底部保存资料（深炭黑）+ 退出登录（轻描边） */}
        <div className="flex items-center justify-between border-t border-[#EFF1F3] pt-5">
          <button
            type="submit"
            disabled={saving || uploadingAvatar}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#0F1419] px-6 text-[14px] font-semibold text-white transition-colors hover:bg-[#272C30] disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            保存资料
          </button>

          <button
            type="button"
            disabled={loggingOut}
            onClick={() => void handleLogout()}
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E5E7EB] bg-white px-4 text-[13px] font-medium text-[#536471] transition-colors hover:border-rose-200 hover:bg-rose-50/70 hover:text-[#F43F5E] disabled:opacity-50"
          >
            {loggingOut ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <LogOut className="h-3.5 w-3.5" />
            )}
            退出登录
          </button>
        </div>
      </form>
    </section>
  );
}
