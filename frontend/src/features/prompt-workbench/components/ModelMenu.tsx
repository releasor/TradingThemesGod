import { useState } from 'react'
import { Check, ChevronUp } from 'lucide-react'

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

type ModelOption = { id: number; name: string; model: string }

export function ModelMenu({
  options,
  value,
  onChange,
}: {
  options: ModelOption[]
  value: number | null
  onChange: (id: number | null) => void
}) {
  const current = options.find((item) => item.id === value)
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="选择模型"
          className="apple-press flex h-9 w-full items-center gap-2 rounded-xl bg-black/[0.05] px-3 text-left text-[13px] text-foreground hover:bg-black/[0.08] dark:bg-white/10 dark:hover:bg-white/[0.16]"
        >
          <span className="min-w-0 flex-1 truncate">
            {current ? current.name : '未配置模型'}
          </span>
          <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#6e6e73]" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        className="w-[220px] rounded-2xl border-black/10 bg-white/95 p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.12)] backdrop-blur-xl dark:border-white/10 dark:bg-[#2c2c2e]/95"
      >
        <p className="px-2.5 pb-1 pt-1 text-[11px] font-medium text-[#6e6e73]">模型</p>
        {options.length === 0 ? (
          <p className="px-2.5 py-2 text-[13px] text-[#6e6e73]">还没有可用模型</p>
        ) : (
          <ul role="listbox" aria-label="选择模型" className="max-h-64 overflow-y-auto">
            {options.map((item) => {
              const selected = item.id === value
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={cn(
                      'flex w-full items-start gap-2 rounded-xl px-2.5 py-2 text-left transition-colors duration-150',
                      selected ? 'bg-[#0071e3] text-white' : 'hover:bg-black/[0.05] dark:hover:bg-white/10'
                    )}
                    onClick={() => {
                      onChange(item.id)
                      setOpen(false)
                    }}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{item.name}</span>
                      <span className={cn('block truncate text-[11px]', selected ? 'text-white/80' : 'text-[#6e6e73]')}>
                        {item.model}
                      </span>
                    </span>
                    {selected ? <Check className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
