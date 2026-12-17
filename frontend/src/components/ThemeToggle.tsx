/** 主题切换组件

支持亮色/暗色/系统主题三种模式。
*/

import { useState, useEffect, useCallback, memo } from 'react'
import { Moon, Sun, Monitor } from 'lucide-react'
import { useT } from '@/i18n/locale'
import { cn } from '@/lib/utils'

/** 主题类型 */
type Theme = 'light' | 'dark' | 'system'

/** 获取系统主题偏好 */
function getSystemTheme(): 'light' | 'dark' {
  if (typeof window === 'undefined') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

/** 应用主题到 DOM */
function applyTheme(theme: Theme): void {
  const resolved = theme === 'system' ? getSystemTheme() : theme

  document.documentElement.classList.remove('light', 'dark')
  document.documentElement.classList.add(resolved)
}

/** 从 localStorage 读取主题 */
function getStoredTheme(): Theme {
  if (typeof window === 'undefined') return 'system'
  return (localStorage.getItem('theme') as Theme) || 'system'
}

/** 保存主题到 localStorage */
function setStoredTheme(theme: Theme): void {
  localStorage.setItem('theme', theme)
}

/** 主题切换 Hook */
export function useTheme() {
  const [theme, setThemeState] = useState<Theme>(getStoredTheme)

  const setTheme = useCallback((newTheme: Theme) => {
    setThemeState(newTheme)
    setStoredTheme(newTheme)
    applyTheme(newTheme)
  }, [])

  // 初始化主题
  useEffect(() => {
    applyTheme(theme)

    // 监听系统主题变化
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleChange = () => {
      if (theme === 'system') {
        applyTheme('system')
      }
    }

    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [theme])

  return { theme, setTheme }
}

/** 主题切换按钮属性 */
interface ThemeToggleProps {
  className?: string
}

const THEME_OPTIONS: { value: Theme; icon: typeof Sun; label: 'account.light' | 'account.dark' | 'theme.system' }[] = [
  { value: 'light', icon: Sun, label: 'account.light' },
  { value: 'dark', icon: Moon, label: 'account.dark' },
  { value: 'system', icon: Monitor, label: 'theme.system' },
]

/** 主题切换按钮 */
export const ThemeToggle = memo(function ThemeToggle({ className }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme()
  const t = useT()

  return (
    <div className={cn('flex w-fit items-center rounded-full bg-black/[0.06] p-0.5 dark:bg-white/10', className)}>
      {THEME_OPTIONS.map(({ value, icon: Icon, label }) => (
        <button
          key={value}
          onClick={() => setTheme(value)}
          className={cn(
            'apple-press rounded-full p-1.5 transition-all duration-200',
            theme === value
              ? 'bg-white text-black shadow-sm dark:bg-[#636366] dark:text-white'
              : 'text-[#6e6e73] hover:text-foreground'
          )}
          title={t(label)}
        >
          <Icon className="h-4 w-4" />
        </button>
      ))}
    </div>
  )
})
