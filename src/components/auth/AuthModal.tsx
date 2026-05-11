import { type FormEvent, useEffect, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { ApiError, login, register } from "@/api";
import { queryClient } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Input,
  Label,
} from "@/components/ui";

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]{3,64}$/;

/** 弹窗居中蓝色声波品牌图标（贴合 V2 登录视觉规范） */
function ModalBrandIcon() {
  return (
    <div className="mx-auto flex h-[52px] w-[52px] items-center justify-center rounded-[15px] bg-[#2563EB] shadow-sm">
      <svg
        viewBox="0 0 32 32"
        fill="none"
        aria-hidden="true"
        className="h-7 w-7 text-white"
      >
        <circle cx="16" cy="16" r="2.6" fill="currentColor" />
        <path
          d="M11.6 11.6C9.6 13.6 9.6 18.4 11.6 20.4"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M20.4 11.6C22.4 13.6 22.4 18.4 20.4 20.4"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M8.3 8.3C4.8 11.8 4.8 20.2 8.3 23.7"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeOpacity="0.72"
        />
        <path
          d="M23.7 8.3C27.2 11.8 27.2 20.2 23.7 23.7"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeOpacity="0.72"
        />
      </svg>
    </div>
  );
}

/** 生产级纯净登录 / 注册弹窗 */
export function AuthModal() {
  const {
    authModalOpen,
    authModalTab,
    authModalReason,
    closeAuthModal,
    setAuth,
  } = useAuthStore();

  const [activeTab, setActiveTab] = useState<"login" | "register">(authModalTab);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // 登录表单状态
  const [account, setAccount] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPwd, setShowLoginPwd] = useState(false);

  // 注册表单状态
  const [regUsername, setRegUsername] = useState("");
  const [regNickname, setRegNickname] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [showRegPwd, setShowRegPwd] = useState(false);

  useEffect(() => {
    if (authModalOpen) {
      setActiveTab(authModalTab);
      setErrorMsg(null);
      setShowLoginPwd(false);
      setShowRegPwd(false);
    }
  }, [authModalOpen, authModalTab]);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setErrorMsg(null);
      closeAuthModal();
    }
  };

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedAccount = account.trim();
    if (!trimmedAccount) {
      setErrorMsg("请输入用户名或邮箱");
      return;
    }
    if (!loginPassword) {
      setErrorMsg("请输入密码");
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await login({
        account: trimmedAccount,
        password: loginPassword,
      });
      setAuth(result);
      void queryClient.invalidateQueries();
      toast.success(`欢迎回来，${result.user.nickname || result.user.username}`);
      setLoginPassword("");
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : "登录失败，请检查账号和密码是否正确";
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const username = regUsername.trim();
    const nickname = regNickname.trim();
    const email = regEmail.trim();

    if (!USERNAME_REGEX.test(username)) {
      setErrorMsg("用户名须为 3-64 位字母、数字、下划线、点或短横线");
      return;
    }
    if (regPassword.length < 6 || regPassword.length > 72) {
      setErrorMsg("密码长度须为 6-72 位");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await register({
        username,
        password: regPassword,
        ...(nickname ? { nickname } : {}),
        ...(email ? { email } : {}),
      });
      setAuth(result);
      void queryClient.invalidateQueries();
      toast.success("注册成功，欢迎加入 EchoFeed");
      setRegPassword("");
    } catch (err) {
      const msg =
        err instanceof ApiError ? err.message : "注册失败，请稍后重试";
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={authModalOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="rounded-[20px] border-[#EFF1F3] bg-white p-7 shadow-xl sm:max-w-[400px]">
        {/* 顶部居中品牌视觉与欢迎语 */}
        <div className="space-y-2.5 pt-1 text-center">
          <ModalBrandIcon />
          <DialogTitle className="pt-1 text-center text-[22px] font-bold tracking-tight text-[#0F1419]">
            欢迎来到 EchoFeed
          </DialogTitle>
          <DialogDescription className="text-center text-[13.5px] leading-relaxed text-[#536471]">
            {authModalReason || "登录后即可发动态、参与讨论与加入圈子"}
          </DialogDescription>
        </div>

        {/* 登录 / 注册双 Tab 分段切换 */}
        <div
          role="tablist"
          aria-label="登录或注册切换"
          className="mt-1 grid grid-cols-2 rounded-[12px] bg-[#F2F4F7] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "login"}
            onClick={() => {
              setActiveTab("login");
              setErrorMsg(null);
            }}
            className={cn(
              "h-9 rounded-[9px] text-[14px] transition-all",
              activeTab === "login"
                ? "bg-white font-semibold text-[#0F1419] shadow-sm"
                : "font-medium text-[#536471] hover:text-[#0F1419]",
            )}
          >
            登录
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "register"}
            onClick={() => {
              setActiveTab("register");
              setErrorMsg(null);
            }}
            className={cn(
              "h-9 rounded-[9px] text-[14px] transition-all",
              activeTab === "register"
                ? "bg-white font-semibold text-[#0F1419] shadow-sm"
                : "font-medium text-[#536471] hover:text-[#0F1419]",
            )}
          >
            注册
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-[10px] border border-rose-200 bg-[#FFF1F2] px-3 py-2 text-xs text-[#F43F5E]"
          >
            {errorMsg}
          </div>
        )}

        {/* 登录表单 */}
        {activeTab === "login" ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label
                htmlFor="auth-login-account"
                className="text-[13px] font-medium text-[#0F1419]"
              >
                用户名或邮箱
              </Label>
              <Input
                id="auth-login-account"
                placeholder="请输入用户名或邮箱"
                autoComplete="username"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                disabled={submitting}
                className="h-11 rounded-[10px] border-[#E5E7EB] bg-white px-3.5 text-[14px] text-[#0F1419] placeholder:text-[#8B98A5] focus-visible:border-[#0F1419] focus-visible:ring-0"
              />
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="auth-login-password"
                className="text-[13px] font-medium text-[#0F1419]"
              >
                密码
              </Label>
              <div className="relative">
                <Input
                  id="auth-login-password"
                  type={showLoginPwd ? "text" : "password"}
                  placeholder="请输入密码"
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  disabled={submitting}
                  className="h-11 rounded-[10px] border-[#E5E7EB] bg-white pl-3.5 pr-10 text-[14px] text-[#0F1419] placeholder:text-[#8B98A5] focus-visible:border-[#0F1419] focus-visible:ring-0"
                />
                <button
                  type="button"
                  onClick={() => setShowLoginPwd((prev) => !prev)}
                  aria-label={showLoginPwd ? "隐藏密码" : "显示密码"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8B98A5] transition-colors hover:text-[#536471]"
                >
                  {showLoginPwd ? (
                    <EyeOff className="h-[18px] w-[18px]" />
                  ) : (
                    <Eye className="h-[18px] w-[18px]" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-[12px] bg-[#0F1419] text-[15px] font-semibold text-white transition-colors hover:bg-[#272C30] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>登录</span>
            </button>
          </form>
        ) : (
          /* 注册表单 */
          <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label
                htmlFor="auth-reg-username"
                className="text-[13px] font-medium text-[#0F1419]"
              >
                用户名 *
              </Label>
              <Input
                id="auth-reg-username"
                placeholder="3-64 位字母、数字、下划线或短横线"
                autoComplete="username"
                value={regUsername}
                onChange={(e) => setRegUsername(e.target.value)}
                disabled={submitting}
                className="h-10 rounded-[10px] border-[#E5E7EB] bg-white px-3.5 text-[14px] text-[#0F1419] placeholder:text-[#8B98A5] focus-visible:border-[#0F1419] focus-visible:ring-0"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label
                  htmlFor="auth-reg-nickname"
                  className="text-[13px] font-medium text-[#0F1419]"
                >
                  昵称（选填）
                </Label>
                <Input
                  id="auth-reg-nickname"
                  placeholder="展示昵称"
                  value={regNickname}
                  onChange={(e) => setRegNickname(e.target.value)}
                  disabled={submitting}
                  className="h-10 rounded-[10px] border-[#E5E7EB] bg-white px-3 text-[14px] text-[#0F1419] placeholder:text-[#8B98A5] focus-visible:border-[#0F1419] focus-visible:ring-0"
                />
              </div>
              <div className="space-y-1.5">
                <Label
                  htmlFor="auth-reg-email"
                  className="text-[13px] font-medium text-[#0F1419]"
                >
                  邮箱（选填）
                </Label>
                <Input
                  id="auth-reg-email"
                  type="email"
                  placeholder="选填邮箱"
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  disabled={submitting}
                  className="h-10 rounded-[10px] border-[#E5E7EB] bg-white px-3 text-[14px] text-[#0F1419] placeholder:text-[#8B98A5] focus-visible:border-[#0F1419] focus-visible:ring-0"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label
                htmlFor="auth-reg-password"
                className="text-[13px] font-medium text-[#0F1419]"
              >
                密码 *
              </Label>
              <div className="relative">
                <Input
                  id="auth-reg-password"
                  type={showRegPwd ? "text" : "password"}
                  placeholder="至少 6 位字符"
                  autoComplete="new-password"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  disabled={submitting}
                  className="h-10 rounded-[10px] border-[#E5E7EB] bg-white pl-3.5 pr-10 text-[14px] text-[#0F1419] placeholder:text-[#8B98A5] focus-visible:border-[#0F1419] focus-visible:ring-0"
                />
                <button
                  type="button"
                  onClick={() => setShowRegPwd((prev) => !prev)}
                  aria-label={showRegPwd ? "隐藏密码" : "显示密码"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8B98A5] transition-colors hover:text-[#536471]"
                >
                  {showRegPwd ? (
                    <EyeOff className="h-[18px] w-[18px]" />
                  ) : (
                    <Eye className="h-[18px] w-[18px]" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-[12px] bg-[#0F1419] text-[15px] font-semibold text-white transition-colors hover:bg-[#272C30] disabled:opacity-60"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>注册并登录</span>
            </button>
          </form>
        )}

        <p className="pt-0.5 text-center text-xs text-[#8B98A5]">
          游客也可直接浏览公开内容
        </p>
      </DialogContent>
    </Dialog>
  );
}
