import { useId } from 'react';
import { useRovingMenu } from '@/hooks/useRovingMenu';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useTheme, type Theme, type IslandTone } from '../hooks/useTheme';
import { Sun, Moon, MonitorSmartphone, Check, ChevronDown, TreePine, Clock } from 'lucide-react';
import { Tooltip, TooltipTrigger, TooltipContent } from './ui/tooltip';
import { cn } from '@/lib/utils';

const menuOrder: Theme[] = ['clean', 'deepspace', 'island', 'auto'];
const toneOrder: IslandTone[] = ['light', 'dark', 'system', 'clock'];

const themeIcons: Record<Theme, typeof Sun> = {
  clean: Sun,
  deepspace: Moon,
  island: TreePine,
  auto: MonitorSmartphone,
};
const toneIcons: Record<IslandTone, typeof Sun> = {
  light: Sun,
  dark: Moon,
  system: MonitorSmartphone,
  clock: Clock,
};

const menuItemClass = cn(
  'w-full flex min-h-9 items-center gap-2.5 px-3 py-2 sm:py-1.5 rounded-md text-left transition-colors cursor-pointer',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 focus-visible:ring-offset-popover',
);

function MenuGroup<T extends string>({ title, options, value, onSelect }: {
  title: string;
  options: Array<{ id: T; label: string; icon: typeof Sun }>;
  value: T;
  onSelect: (id: T) => void;
}) {
  return (
    <div role="group" aria-label={title}>
      <div className="px-3 py-1.5 border-b border-border/50">
        <span className="text-xxs font-mono font-bold uppercase tracking-[0.12em] text-muted-foreground">
          {title}
        </span>
      </div>
      <div className="p-1" role="none">
        {options.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="menuitemradio" tabIndex={-1}
            aria-checked={id === value}
            onClick={() => onSelect(id)}
            className={cn(menuItemClass, id === value ? 'bg-primary/15 text-primary' : 'hover:bg-muted/50 text-foreground')}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="text-xs font-mono font-medium">{label}</span>
            {id === value && <Check className="ml-auto h-3.5 w-3.5 shrink-0" aria-hidden />}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Primary button toggles brightness. The chevron selects a skin or an Island schedule. */
export function ThemeSwitcher() {
  const { t } = useTranslation();
  const { theme, resolvedTheme, appearance, islandTone, setIslandTone, setTheme } = useTheme();
  const reduceMotion = useReducedMotion();
  const menuId = useId();

  const menu = useRovingMenu();
  const dropdownOpen = menu.open;

  const isIsland = resolvedTheme === 'island';
  const nextTone = appearance === 'dark' ? 'light' : 'dark';
  const nextTheme = nextTone === 'dark' ? 'deepspace' : 'clean';
  const Icon = toneIcons[appearance];
  const NextIcon = toneIcons[nextTone];
  const label = isIsland ? t(`theme.tone.${appearance}`) : t(`theme.${resolvedTheme}`);
  const nextLabel = isIsland ? t(`theme.tone.${nextTone}`) : t(`theme.${nextTheme}`);
  const cycleTheme = () => isIsland ? setIslandTone(nextTone) : setTheme(nextTheme);

  const iconMotion = reduceMotion
    ? { initial: false, animate: { rotate: 0, opacity: 1 }, exit: { opacity: 1 } }
    : {
        initial: { rotate: -90, opacity: 0 },
        animate: { rotate: 0, opacity: 1 },
        exit: { rotate: 90, opacity: 0 },
      };

  return (
    <div ref={menu.rootRef} onBlur={e => menu.onBlur(e.relatedTarget)} className="relative inline-flex items-stretch">
      {/* === Primary action: cycle to next theme === */}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={cycleTheme}
            aria-label={isIsland ? t('theme.changeTone', { next: nextLabel }) : t('theme.cycleTo', {
              next: nextLabel,
              defaultValue: `Switch to ${nextLabel} theme`,
            })}
            className={cn(
              'group relative h-9 w-9 sm:h-7 sm:w-7 inline-flex items-center justify-center',
              'rounded-l-md rounded-r-none',
              'text-foreground hover:text-primary hover:bg-muted/60',
              'transition-colors duration-200 ease-out cursor-pointer overflow-hidden',
              'focus-visible:outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset',
            )}
          >
            <span className="relative inline-flex h-3.5 w-3.5 items-center justify-center">
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={appearance}
                  className="absolute inset-0 flex items-center justify-center"
                  {...iconMotion}
                  transition={
                    reduceMotion
                      ? { duration: 0 }
                      : { duration: 0.2, ease: [0.22, 1, 0.36, 1] }
                  }
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden />
                </motion.span>
              </AnimatePresence>
            </span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="text-xs font-mono">
          <div className="flex items-center gap-1.5">
            <span className="text-muted-foreground">{label}</span>
            <span className="text-muted-foreground/50">→</span>
            <NextIcon className="h-3 w-3 text-primary" aria-hidden />
            <span className="font-bold">{nextLabel}</span>
          </div>
        </TooltipContent>
      </Tooltip>

      {/* === Hairline divider between halves === */}
      <span
        aria-hidden
        className="self-stretch w-px bg-border/60 my-1 pointer-events-none"
      />

      {/* === Secondary action: open dropdown for direct selection === */}
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            ref={menu.triggerRef} onClick={menu.toggle} onKeyDown={menu.onTriggerKey}
            aria-haspopup="menu"
            aria-expanded={dropdownOpen}
            aria-controls={dropdownOpen ? menuId : undefined}
            aria-label={t('theme.select')}
            className={cn(
              'h-9 w-8 sm:h-7 sm:w-7 inline-flex items-center justify-center',
              'rounded-r-md rounded-l-none',
              'text-muted-foreground hover:text-foreground hover:bg-muted/60',
              'transition-colors duration-200 ease-out cursor-pointer',
              'focus-visible:outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset',
              dropdownOpen && 'bg-muted/60 text-foreground',
            )}
          >
            <ChevronDown
              className={cn(
                'h-3 w-3 transition-transform duration-200 ease-out',
                dropdownOpen && 'rotate-180',
              )}
              aria-hidden
            />
          </button>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="text-xs font-mono">
          {t('theme.title')}
        </TooltipContent>
      </Tooltip>

      {/* === Dropdown menu === */}
      <AnimatePresence>
        {dropdownOpen && (
          <motion.div
            id={menuId} ref={menu.menuRef} onKeyDown={menu.onMenuKey}
            role="menu"
            aria-label={t('theme.title')}
            initial={reduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: -4 }}
            transition={reduceMotion ? { duration: 0 } : { duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="absolute right-0 top-full mt-1.5 w-48 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-lg border border-border/50 bg-popover/95 backdrop-blur-xl shadow-xl z-50 hud-dropdown"
          >
            <MenuGroup
              title={t('theme.title')}
              value={theme}
              options={menuOrder.map(id => ({ id, label: t(`theme.${id}`), icon: themeIcons[id] }))}
              onSelect={next => { setTheme(next); menu.close(); }}
            />
            {isIsland && (
              <MenuGroup
                title={t('theme.tone.title')}
                value={islandTone}
                options={toneOrder.map(id => ({ id, label: t(`theme.tone.${id}`), icon: toneIcons[id] }))}
                onSelect={next => { setIslandTone(next); menu.close(); }}
              />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
