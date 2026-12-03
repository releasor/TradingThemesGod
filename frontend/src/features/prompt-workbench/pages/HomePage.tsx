import { useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

import { Rise } from '@/components/Rise'
import { TechText } from '@/components/TechText/TechText'
import AnimatedList, { type AnimatedListItem } from '@/components/react-bits/AnimatedList/AnimatedList'
import { useListTheme } from '@/components/react-bits/AnimatedList/useListTheme'

const ENTRIES = [
  { to: '/prompt/optimize', title: '优化', detail: '把已有 Prompt 说清楚' },
  { to: '/prompt/design', title: '设计', detail: '按目标写出可复用 Prompt' },
  { to: '/prompt/library', title: '我的 Prompt', detail: '保存和继续编辑' },
  { to: '/prompt/chat', title: '自由聊天', detail: '直接和模型对话' },
] as const

const ENTRY_ITEMS: AnimatedListItem[] = ENTRIES.map((entry) => ({
  id: entry.to,
  title: entry.title,
  description: entry.detail,
  meta: <ChevronRight className="h-4 w-4" aria-hidden />,
}))

export function HomePage() {
  const navigate = useNavigate()
  const theme = useListTheme()

  return (
    <div className="h-full overflow-y-auto px-6 py-12" data-testid="prompt-home">
      <Rise className="mx-auto w-full max-w-[640px]">
        <p className="text-[13px] font-medium text-[#6e6e73] dark:text-[#a1a1a6]">Prompt</p>
        <h1 className="sr-only">更好的 Prompt</h1>
        <div className="relative mt-3 h-[128px] w-full text-[#1d1d1f] dark:text-white">
          <TechText
            text="更好的 Prompt"
            fontWeight={600}
            fontSize={150}
            align="left"
            tight
            reveal="letter"
            dashLength={4}
            dashGap={2}
            specks={15}
            intro="none"
            introDuration={2}
            clickKick
            guides={false}
          />
        </div>
        <p className="mt-3 text-[17px] leading-snug text-[#6e6e73] dark:text-[#a1a1a6]">
          优化、设计、保存，或直接和模型聊。
        </p>
        <div className="mt-10">
          <AnimatedList
            items={ENTRY_ITEMS}
            animation="pop"
            frame={false}
            appearance="bar"
            radius={12}
            theme={theme}
            width="100%"
            maxHeight="none"
            showGradients={false}
            displayScrollbar={false}
            onItemSelect={(item) => {
              if (typeof item === 'object' && item.id) navigate(String(item.id))
            }}
          />
        </div>
      </Rise>
    </div>
  )
}
