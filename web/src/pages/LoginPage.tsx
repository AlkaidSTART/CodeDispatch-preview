import { GitlabLogoSimpleIcon } from '@phosphor-icons/react'
import { motion } from 'motion/react'

export function LoginPage() {
  const oauthFailed =
    new URLSearchParams(window.location.search).get('oauth') === 'failed'
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#FAFAFA] px-6 py-8">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-sm rounded-2xl border border-neutral-200/85 bg-white p-8 shadow-[0_8px_30px_rgba(0,0,0,0.03)]"
      >
        <div className="mb-7 flex flex-col items-center text-center">
          <span className="mb-4 flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-neutral-200/90 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
            <img
              src="/logo.webp"
              alt="CodeDispatch"
              className="h-9 w-9 object-contain"
            />
          </span>
          <h1 className="text-[18px] font-semibold tracking-tight text-neutral-950">
            登录 CodeDispatch
          </h1>
          <p className="mt-1.5 text-[13px] text-neutral-500">
            GitLab 负责工作台身份；GitHub 与 Gitee 在登录后单独连接。
          </p>
        </div>
        {oauthFailed ? (
          <p
            role="alert"
            className="mb-4 break-words rounded-lg bg-red-50 px-3 py-2 text-[12.5px] text-red-700"
          >
            GitLab OAuth 登录失败，请检查授权配置后重试。
          </p>
        ) : null}
        <a
          href="/api/v1/auth/gitlab/start"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-2.5 text-[13.5px] font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-colors hover:bg-neutral-800"
        >
          <GitlabLogoSimpleIcon size={17} weight="fill" />
          <span>使用 GitLab OAuth2 登录</span>
        </a>
        <p className="mt-4 text-center text-[11.5px] leading-relaxed text-neutral-400">
          GitHub / Gitee 不会用于登录，可在「系统设置」中按个人账号授权。
        </p>
      </motion.div>
    </div>
  )
}
