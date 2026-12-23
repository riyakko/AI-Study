import { Home, Library, PlusCircle, Search } from 'lucide-react';

/**
 * Sticky bottom navigation bar shown on mobile (< sm) so primary navigation
 * (Home, Study sets, New set, Search) is always within thumb reach.
 */
export default function MobileNav({ view, setCount = 0, onHome, onOpenLibrary, onNew, onOpenPalette }) {
  const items = [
    { id: 'home', label: 'Home', icon: Home, active: view === 'home', onClick: onHome },
    { id: 'library', label: 'Sets', icon: Library, active: view === 'library', badge: setCount, onClick: onOpenLibrary },
    { id: 'new', label: 'New', icon: PlusCircle, active: view === 'new', onClick: onNew },
    { id: 'search', label: 'Search', icon: Search, active: false, onClick: onOpenPalette },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-stone-200/90 bg-paper/95 backdrop-blur-md dark:border-stone-800/90 dark:bg-stone-950/95 sm:hidden print:hidden"
    >
      <div className="grid grid-cols-4">
        {items.map(({ id, label, icon: Icon, active, badge, onClick }) => (
          <button
            key={id}
            type="button"
            onClick={onClick}
            className={`relative flex touch-manipulation flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors ${
              active
                ? 'text-ink-700 dark:text-ink-300'
                : 'text-stone-500 active:text-stone-900 dark:text-stone-400 dark:active:text-stone-100'
            }`}
          >
            <span className="relative">
              <Icon className="h-5 w-5" />
              {badge > 0 && (
                <span className="absolute -right-2.5 -top-1 rounded-full bg-ink-700 px-1 text-[9px] font-semibold leading-tight text-white dark:bg-ink-500">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </span>
            <span>{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
