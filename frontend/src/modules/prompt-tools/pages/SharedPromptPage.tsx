import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'

import { useToastContext } from '@/App'
import { fetchSharedPrompt } from '@/modules/prompt-tools/api/library'
import { btnPrimary } from '@/modules/prompt-tools/ui'

export function SharedPromptPage() {
  const { token = '' } = useParams()
  const toast = useToastContext()
  const [copied, setCopied] = useState(false)
  const { data, isLoading, isError } = useQuery({
    queryKey: ['shared-prompt', token],
    queryFn: () => fetchSharedPrompt(token),
    enabled: Boolean(token),
    retry: false,
  })

  async function copyBody() {
    if (!data) return
    try {
      await navigator.clipboard.writeText(data.body)
      setCopied(true)
      toast.success('已复制 Prompt')
    } catch {
      toast.error('复制失败')
    }
  }

  return (
    <div className="h-full overflow-y-auto px-5 py-8" data-testid="shared-prompt-page">
      <article className="mx-auto flex w-full max-w-[760px] flex-col gap-4">
        {isLoading ? <p className="text-sm text-[#6e6e73]">加载分享…</p> : null}
        {isError ? (
          <div className="space-y-3">
            <h1 className="text-[28px] font-semibold tracking-[-0.022em]">分享已关闭</h1>
            <p className="text-[15px] text-muted-foreground">这条链接不存在，或作者已停止分享。</p>
            <Link to="/prompt" className="text-[14px] text-primary">
              回到工作台
            </Link>
          </div>
        ) : null}
        {data ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-muted-foreground">分享的 Prompt</p>
                <h1 className="mt-1 text-[28px] font-semibold leading-tight tracking-[-0.022em]">{data.title}</h1>
                {data.category ? (
                  <p className="mt-2 text-[13px] text-muted-foreground">{data.category}</p>
                ) : null}
              </div>
              <button type="button" className={btnPrimary} onClick={() => void copyBody()}>
                {copied ? '已复制' : '复制 Prompt'}
              </button>
            </div>
            <pre
              data-swarm-target=""
              className="whitespace-pre-wrap break-words rounded-xl border border-black/10 bg-transparent px-4 py-3 text-[15px] leading-7 text-[#1d1d1f] dark:border-white/10 dark:text-[#f5f5f5]"
            >
              {data.body}
            </pre>
          </>
        ) : null}
      </article>
    </div>
  )
}
