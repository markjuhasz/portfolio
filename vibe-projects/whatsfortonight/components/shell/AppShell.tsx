'use client';

/**
 * WHA-9 contextual panel ownership (setUtility → right aside on xl; stacked under main on smaller):
 * - `/browse/tonight` (and legacy `/`) → TonightDetailsPanel (app/browse/tonight/page.tsx)
 * - `/recipes/[id]` → RecipeShoppingPanel via RecipeDetailUtilityHost (components/RecipeDetail.tsx)
 * - `/browse/discovery` (and legacy `/discover`) → DiscoverContextPanel (app/browse/discovery/page.tsx)
 * - `/browse/saved` → SavedRecipesHub (app/browse/saved/page.tsx); legacy `/saved` redirects here
 * - `/plan` → PlannerContextPanel + RecipeShoppingPanel for selected slot (app/plan/plan-client.tsx)
 * - `/fridge` / `/pantry` → StorageContextPanel (app/pantry/page.tsx)
 */
import { type ReactNode } from 'react';
import { ShellProvider, useShell } from '@/lib/shell/context';
import { RecipeIngredientShopBridgeProvider } from '@/components/recipe/RecipeIngredientShopBridge';
import NavRail from './NavRail';
import MobileTabBar from './MobileTabBar';

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <ShellProvider>
      <RecipeIngredientShopBridgeProvider>
        <AppShellGrid>{children}</AppShellGrid>
      </RecipeIngredientShopBridgeProvider>
    </ShellProvider>
  );
}

/** Main | panel split + chevron toward the right edge (hide rail). */
function CollapsePanelIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M9 5v14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M13 9l4 3-4 3"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Same split + chevron toward main (show rail). */
function ExpandPanelIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M9 5v14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M15 9l-4 3 4 3"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function AppShellGrid({ children }: { children: ReactNode }) {
  const { utility, utilityPanelCollapsed, setUtilityPanelCollapsed } = useShell();

  const hasUtility = Boolean(utility);
  const showWidePanel = hasUtility && !utilityPanelCollapsed;

  return (
    <div className="h-[100dvh] max-h-[100dvh] min-h-0 flex flex-col bg-paper text-ink overflow-hidden">
      <div
        className={`flex flex-1 min-h-0 w-full xl:grid xl:h-full xl:min-h-0 ${
          showWidePanel
            ? 'xl:grid-cols-[minmax(220px,280px)_minmax(0,1fr)_minmax(300px,380px)]'
            : 'xl:grid-cols-[minmax(220px,280px)_minmax(0,1fr)]'
        }`}
      >
        <NavRail />
        <div className="flex flex-col min-w-0 min-h-0 flex-1 xl:h-full xl:min-h-0">
          <main className="flex-1 overflow-y-auto min-h-0 pb-24 lg:pb-6 px-4 py-6 lg:px-8">
            {children}
            {utility ? (
              <div className="xl:hidden mt-10 pt-8 border-t border-border-subtle">
                <p className="text-xs font-medium uppercase tracking-wide text-ink-muted mb-4">
                  Details
                </p>
                {utility}
              </div>
            ) : null}
          </main>
        </div>
        {hasUtility && showWidePanel ? (
          <aside
            className="hidden xl:flex relative flex-col min-h-0 h-full min-w-0 border-l border-border-subtle bg-paper"
            aria-label="Context panel"
            id="app-context-panel"
          >
            <div className="absolute top-3 right-4 z-20">
              <button
                type="button"
                onClick={() => setUtilityPanelCollapsed(true)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-border-subtle bg-paper text-ink-muted shadow-sm hover:bg-soft-blue/50 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical transition-colors"
                aria-expanded
                aria-controls="app-context-panel"
                title="Collapse panel"
              >
                <span className="sr-only">Collapse context panel</span>
                <CollapsePanelIcon />
              </button>
            </div>
            <div className="flex flex-1 flex-col min-h-0 min-w-0 overflow-hidden">
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-5 pt-12 pb-4">
                {utility}
              </div>
            </div>
          </aside>
        ) : null}
      </div>

      {hasUtility && utilityPanelCollapsed ? (
        <button
          type="button"
          onClick={() => setUtilityPanelCollapsed(false)}
          className="hidden xl:flex fixed top-4 right-4 z-[60] h-10 w-10 items-center justify-center rounded-full border border-border-subtle bg-paper text-ink-muted shadow-md hover:bg-soft-blue/50 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-botanical transition-colors"
          aria-expanded={false}
          aria-controls="app-context-panel"
          title="Expand context panel"
        >
          <span className="sr-only">Expand context panel</span>
          <ExpandPanelIcon />
        </button>
      ) : null}

      <MobileTabBar />
    </div>
  );
}
