import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'

import { Rise } from '@/components/Rise'
import { TechText } from '@/components/TechText/TechText'
import AnimatedList, { type AnimatedListItem } from '@/components/react-bits/AnimatedList/AnimatedList'
import { useListTheme } from '@/components/react-bits/AnimatedList/useListTheme'
import { useT } from '@/i18n/locale'

const ENTRIES = [
  { to: '/prompt/optimize', title: 'nav.optimize', detail: 'home.optimizeDetail' },
  { to: '/prompt/design', title: 'nav.design', detail: 'home.designDetail' },
  { to: '/prompt/video', title: 'nav.video', detail: 'home.videoDetail' },
  { to: '/prompt/flows', title: 'nav.flows', detail: 'home.flowsDetail' },
  { to: '/prompt/library', title: 'nav.library', detail: 'home.libraryDetail' },
  { to: '/prompt/chat', title: 'nav.chat', detail: 'home.chatDetail' },
] as const

export function HomePage() {
  const navigate = useNavigate()
  const theme = useListTheme()
  const t = useT()
  const entryItems = useMemo<AnimatedListItem[]>(
    () =>
      ENTRIES.map((entry) => ({
        id: entry.to,
        title: t(entry.title),
        description: t(entry.detail),
        meta: <ChevronRight className="h-4 w-4" aria-hidden />,
      })),
    [t]
  )

  return (
    <div className="h-full overflow-y-auto px-6 py-12" data-testid="prompt-home">
      <Rise className="mx-auto w-full max-w-[640px]">
        <p className="text-[13px] font-medium text-muted-foreground">Prompt</p>
        <h1 className="sr-only">{t('home.title')}</h1>
        <div className="relative mt-3 h-[128px] w-full text-[#1d1d1f] dark:text-white">
          <div className="prompt-hero-glow" aria-hidden="true" />
          <TechText
            className="relative z-[1]"
            text={t('home.title')}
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
        <p className="mt-3 text-[17px] leading-snug text-muted-foreground">
          {t('home.subtitle')}
        </p>
        <div className="mt-10">
          <AnimatedList
            items={entryItems}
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
