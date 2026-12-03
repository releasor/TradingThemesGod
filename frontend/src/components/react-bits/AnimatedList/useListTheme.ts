import { useEffect, useState } from 'react'

function isDark() {
  return document.documentElement.classList.contains('dark')
}

export function useListTheme(): 'light' | 'dark' {
  const [dark, setDark] = useState(() => typeof document !== 'undefined' && isDark())

  useEffect(() => {
    const root = document.documentElement
    const sync = () => setDark(isDark())
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(root, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  return dark ? 'dark' : 'light'
}
