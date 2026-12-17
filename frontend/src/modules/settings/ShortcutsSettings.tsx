import { SettingsSubnav } from '@/components/SettingsSubnav'
import { KEYBOARD_SHORTCUTS } from '@/components/keyboardShortcuts'
import { useT, type MessageKey } from '@/i18n/locale'

const SHORTCUT_LABEL: Record<string, MessageKey> = {
  '?': 'settings.shortcutHelp',
  Esc: 'settings.shortcutClose',
}

/** 快捷键设置页 */
export function ShortcutsSettings() {
  const t = useT()
  return (
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] dark:bg-black dark:text-[#f5f5f7]">
      <main className="mx-auto w-full max-w-[1080px] space-y-8 px-4 py-10 sm:px-6">
        <header className="space-y-4">
          <div>
            <h1 className="text-[34px] font-semibold leading-none tracking-[-0.03em]">{t('settings.shortcuts')}</h1>
            <p className="mt-2 text-[15px] text-[#6e6e73] dark:text-[#a1a1a6]">{t('settings.shortcutsHint')}</p>
          </div>
          <SettingsSubnav />
        </header>

        <div className="max-w-[720px] overflow-hidden rounded-[18px] bg-white dark:bg-[#1c1c1e]">
          {KEYBOARD_SHORTCUTS.map((shortcut, index) => (
            <div
              key={shortcut.key}
              className={
                index > 0
                  ? 'flex items-center justify-between gap-4 border-t border-black/[0.06] px-4 py-3 dark:border-white/10'
                  : 'flex items-center justify-between gap-4 px-4 py-3'
              }
            >
              <span className="text-[15px]">{SHORTCUT_LABEL[shortcut.key] ? t(SHORTCUT_LABEL[shortcut.key]) : shortcut.description}</span>
              <kbd className="inline-flex h-7 min-w-[28px] items-center justify-center rounded-md bg-[#f2f2f7] px-2 text-[13px] font-medium dark:bg-white/10">
                {shortcut.key}
              </kbd>
            </div>
          ))}
        </div>
      </main>
    </div>
  )
}
