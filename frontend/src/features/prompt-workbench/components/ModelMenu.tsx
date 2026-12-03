import GlideSelect from '@/components/react-bits/GlideSelect/GlideSelect'
import { useListTheme } from '@/components/react-bits/AnimatedList/useListTheme'

import './ModelMenu.css'

type ModelOption = { id: number; name: string; model: string }

const COLORS = {
  light: {
    accentColor: '#1d1d1f',
    surfaceColor: '#f2f2f7',
    highlightColor: '#e4e4e7',
    textColor: '#1d1d1f',
  },
  dark: {
    accentColor: '#f5f5f5',
    surfaceColor: '#27272a',
    highlightColor: '#3f3f46',
    textColor: '#f5f5f5',
  },
} as const

export function ModelMenu({
  options,
  value,
  onChange,
}: {
  options: ModelOption[]
  value: number | null
  onChange: (id: number | null) => void
}) {
  const theme = useListTheme()
  const selected = value != null && options.some((item) => item.id === value) ? String(value) : ''

  return (
    <GlideSelect
      className="model-glide"
      options={options.map((item) => ({ value: String(item.id), label: item.name, tag: item.model }))}
      value={selected}
      onChange={(next) => {
        const id = Number(next)
        onChange(Number.isFinite(id) ? id : null)
      }}
      placeholder="未配置模型"
      ariaLabel="选择模型"
      showTags
      placement="top"
      align="left"
      size="md"
      radius={12}
      menuWidth={220}
      disabled={options.length === 0}
      {...COLORS[theme]}
    />
  )
}
