import GlideSelect, { type GlideSelectOption } from '@/components/react-bits/GlideSelect/GlideSelect'
import { useListTheme } from '@/components/react-bits/AnimatedList/useListTheme'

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

/** Full-width form select. The menu pops down and flips upward when the field is near the bottom. */
export function FieldGlideSelect({
  options,
  value,
  onChange,
  ariaLabel,
  placeholder = '选择',
  disabled = false,
  size = 'lg',
  placement = 'bottom',
}: {
  options: GlideSelectOption[]
  value: string
  onChange: (value: string) => void
  ariaLabel: string
  placeholder?: string
  disabled?: boolean
  size?: 'sm' | 'md' | 'lg'
  placement?: 'top' | 'bottom'
}) {
  const theme = useListTheme()
  return (
    <GlideSelect
      className="glide-select--field"
      options={options}
      value={value}
      onChange={(next) => onChange(next)}
      placeholder={placeholder}
      ariaLabel={ariaLabel}
      showTags={options.some((item) => item.tag)}
      placement={placement}
      align="left"
      size={size}
      radius={16}
      menuWidth={320}
      disabled={disabled}
      {...COLORS[theme]}
    />
  )
}
