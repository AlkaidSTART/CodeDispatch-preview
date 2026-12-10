import { Link } from '@tanstack/react-router'
import { CommandIcon, GitlabLogoSimpleIcon } from '@phosphor-icons/react'
import { motion } from 'motion/react'

export function LoginPage() {
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-[#FAFAFA] px-6">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
        className="w-full max-w-sm rounded-2xl border border-neutral-200/85 bg-white p-8 shadow-[0_8px_30px_rgba(0,0,0,0.03)]"
      >
        <div className="mb-7 flex flex-col items-center text-center">
          <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-neutral-200/90 bg-[#FAFAFA] text-neutral-900">
            <CommandIcon size={20} weight="bold" />
          </span>
          <h1 className="text-[18px] font-semibold tracking-tight text-neutral-950">
            登录 CodeDispatch
          </h1>
          <p className="mt-1.5 text-[13px] text-neutral-500">
            使用内部自建 GitLab 账号统一授权登录
          </p>
        </div>

        <Link
          to="/inbox"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-2.5 text-[13.5px] font-medium text-white shadow-[0_1px_2px_rgba(0,0,0,0.08)] transition-colors hover:bg-neutral-800"
        >
          <GitlabLogoSimpleIcon size={17} weight="fill" />
          <span>使用 GitLab OAuth2 登录</span>
        </Link>
      </motion.div>
    </div>
  )
}
