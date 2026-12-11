import { SignOutIcon, UserCircleIcon } from '@phosphor-icons/react'
import { Button } from '../../../components/ui'

interface AccountCardProps {
  username: string
  signingOut: boolean
  onSignOut: () => void
}

export function AccountCard({
  username,
  signingOut,
  onSignOut,
}: AccountCardProps) {
  return (
    <section className="flex flex-col justify-between gap-4 rounded-2xl border border-neutral-200/80 bg-white p-5 sm:flex-row sm:items-center">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-[#FAFAFA] text-neutral-700">
          <UserCircleIcon size={21} weight="duotone" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[14px] font-medium text-neutral-950">平台账号</h2>
          <p className="mt-0.5 truncate text-[12.5px] text-neutral-500">
            {username ? `@${username}` : '正在读取账号…'}
          </p>
        </div>
      </div>
      <Button
        variant="secondary"
        size="sm"
        disabled={signingOut || !username}
        leadingIcon={<SignOutIcon size={14} />}
        onClick={onSignOut}
        className="self-start sm:self-center"
      >
        {signingOut ? '正在退出…' : '退出登录'}
      </Button>
    </section>
  )
}
