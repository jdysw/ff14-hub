import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from 'react';
import { ArrowLeft, ArrowUpRight, Plus, Search, X } from 'lucide-react';
import {
  canonicalNavUrl,
  DEFAULT_CATEGORIES,
  resolveDirectoryCategory,
  splitDirectoryCategory,
  withHomeModules,
} from '@ff14-hub/shared';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/utils';
import { useSiteSettings, type SiteSettings } from '../admin/site-settings';
import { useCalendarAdminSession } from '../events/calendar-admin-session';
import { PublicCalendarPage } from '../events/PublicCalendarPage';
import { parseFishLink } from '../fish/fish-link';
import { FishingBoard, type FishDetailSelection } from '../fish/FishingBoard';
import { HousingHome } from '../housing/HousingHome';
import { HousingContext, useHousingState } from '../housing/housing-state';
import { MarketHome } from '../market/MarketHome';
import { PvpBoard } from '../pvp/PvpBoard';
import { PwaStatusBar } from '../pwa/PwaStatusBar';
import { HomeOfficialEvents } from '../shell/HomeOfficialEvents';
import { WeatherHome } from '../weather/WeatherHome';
import { startAutomaticSync } from './automatic-sync';
import type { DataSection } from './DataManagementPanel';
import { directoryLinks, type BrowserLink } from './directory-links';
import { localFishingData } from './fish-port';
import { startFishcakeSync } from './fishcake-sync';
import { GlobalSearch } from './GlobalSearch';
import { HomeLiveStrip } from './HomeLiveStrip';
import { startLocalNotifications } from './local-notifications';
import { LocalModuleOverlay, type ModuleOrigin } from './LocalModuleOverlay';
import { LocalSettings, type SettingsTab } from './LocalSettings';
import { ModuleGrid } from './ModuleGrid';
import { SiteIcon } from './SiteIcon';
import type { FeatureTarget, FishSearchTarget } from './site-search';
import { createLocalStore, type HomeSection, type LocalData } from './store';
import { TodoBoard } from './TodoBoard';
import { UiIcon } from './UiIcon';
import { useNavigationCatalog } from './use-navigation-catalog';

const SiteAdminPage = lazy(() =>
  import('../admin/SiteAdminPage').then((module) => ({ default: module.SiteAdminPage })),
);
const MarketBoard = lazy(() =>
  import('../market/MarketBoard').then((module) => ({ default: module.MarketBoard })),
);
const WeatherBoard = lazy(() =>
  import('../weather/WeatherBoard').then((module) => ({ default: module.WeatherBoard })),
);
const HousingBoard = lazy(() =>
  import('../housing/HousingBoard').then((module) => ({ default: module.HousingBoard })),
);

type LocalView = 'home' | 'settings' | 'admin';
type LocalModuleKind = HomeSection | 'plan';
type OpenModule = (
  kind: LocalModuleKind,
  fishFilters?: FishDetailSelection,
  eventId?: string,
  detail?: { marketQuery?: string; weatherZoneId?: number },
) => void;

function siteDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function directoryEmptyHeading({
  hasFilters,
  catalogError,
}: Readonly<{ hasFilters: boolean; catalogError: boolean }>) {
  if (hasFilters) return '没有找到匹配的网站';
  if (catalogError) return '暂时无法读取公共目录';
  return '还没有网站';
}

function moduleReturnFocus() {
  if (document.activeElement instanceof HTMLElement) {
    return document.activeElement;
  }
  return null;
}

function LocalHeader({
  setView,
  view,
  siteSettings,
  setSearchOpen,
  focusSearchResult,
  searchOpen,
  showSearch,
  searchRef,
  search,
  setSearch,
  closeSearch,
  data,
  openModule,
}: Readonly<{
  setView: Dispatch<SetStateAction<LocalView>>;
  view: LocalView;
  siteSettings: SiteSettings;
  setSearchOpen: Dispatch<SetStateAction<boolean>>;
  focusSearchResult: () => void;
  searchOpen: boolean;
  showSearch: () => void;
  searchRef: RefObject<HTMLInputElement | null>;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  closeSearch: () => void;
  data: LocalData | null;
  openModule: OpenModule;
}>) {
  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-card/85 backdrop-blur-lg">
      <div className="mx-auto grid w-full max-w-[1320px] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-2.5 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,min(660px,46vw))_minmax(0,1fr)] lg:gap-5 lg:py-3">
        <button
          type="button"
          onClick={() => setView('home')}
          aria-current={view === 'home' ? 'page' : undefined}
          aria-label={siteSettings.siteName + ' 首页'}
          className="inline-flex min-h-10 min-w-0 items-center gap-3 justify-self-start rounded-xl text-left text-foreground transition hover:opacity-85"
        >
          <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl border border-border/80 bg-background/80 shadow-2xs">
            <img
              className="size-7 object-contain"
              src="/icons/aetheryte.svg"
              alt=""
              width={28}
              height={28}
            />
          </span>
          <h1 className="truncate text-lg font-bold tracking-tight text-foreground sm:text-xl">
            {siteSettings.siteName}
          </h1>
        </button>

        <div className="col-span-full row-start-2 flex w-full max-w-[660px] justify-self-center lg:col-span-1 lg:col-start-2 lg:row-start-1">
          <form
            role="search"
            aria-label="全站搜索"
            onSubmit={(event) => {
              event.preventDefault();
              setSearchOpen(true);
              focusSearchResult();
            }}
            className="flex min-h-10 w-full items-center gap-1.5 rounded-xl border border-input/90 bg-background/75 px-2 shadow-2xs transition focus-within:border-primary focus-within:bg-card focus-within:shadow-sm focus-within:ring-[3px] focus-within:ring-ring/20"
          >
            <button
              type="button"
              aria-label="全站搜索"
              aria-expanded={searchOpen}
              aria-controls="global-search-results"
              onClick={showSearch}
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-primary transition hover:bg-secondary"
            >
              <Search className="size-4" aria-hidden="true" />
            </button>
            <label className="visually-hidden" htmlFor="global-search-input">
              全站搜索关键词
            </label>
            <input
              id="global-search-input"
              ref={searchRef}
              type="search"
              value={search}
              maxLength={100}
              autoComplete="off"
              placeholder="网站、鱼名、活动或功能"
              aria-controls="global-search-results"
              onFocus={showSearch}
              onClick={() => setSearchOpen(true)}
              onChange={(event) => {
                setSearch(event.target.value);
                setSearchOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Escape') {
                  event.preventDefault();
                  closeSearch();
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setSearchOpen(true);
                  focusSearchResult();
                }
              }}
              className="h-9 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
            />
            {search ? (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => {
                  setSearch('');
                  showSearch();
                }}
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            ) : (
              <kbd
                aria-hidden="true"
                className="hidden min-w-6 rounded border border-border bg-card px-1.5 py-0.5 text-center text-xs text-muted-foreground sm:inline-block"
              >
                /
              </kbd>
            )}
          </form>
        </div>

        <div className="col-start-2 row-start-1 flex items-center gap-1.5 justify-self-end whitespace-nowrap lg:col-start-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!data}
            onClick={() => openModule('notes')}
            className="rounded-full px-2.5 text-xs font-medium text-muted-foreground hover:text-primary sm:px-3 sm:text-[13px]"
          >
            我的待办
          </Button>
          {view === 'home' && data ? (
            <Button
              variant="ghost"
              size="sm"
              asChild
              className="hidden rounded-full px-3 text-[13px] font-medium text-primary sm:inline-flex"
            >
              <a href="#local-navigation">导航站 ↓</a>
            </Button>
          ) : null}
          {view !== 'home' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setView('home')}
              className="rounded-full px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground sm:px-3 sm:text-[13px]"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>返回</span>
            </Button>
          )}
          <button
            type="button"
            aria-label={view === 'settings' ? '返回首页' : '设置'}
            aria-pressed={view === 'settings'}
            onClick={() => setView(view === 'settings' ? 'home' : 'settings')}
            className={cn(
              'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition sm:text-[13px]',
              view === 'settings'
                ? 'border-primary/40 bg-secondary font-semibold text-primary'
                : 'border-border bg-card text-muted-foreground hover:bg-secondary/60 hover:text-primary',
            )}
          >
            <UiIcon name="gear" className="size-3.5" />
            <span>设置</span>
          </button>
        </div>
      </div>
    </header>
  );
}

function DirectorySection({
  hasFilters,
  filteredLinks,
  allLinks,
  favorites,
  setFavorites,
  setSettingsTab,
  setView,
  clearFilters,
  category,
  setCategory,
  setSubcategory,
  groups,
  subgroups,
  subcategory,
  catalogError,
  reloadCatalog,
  catalogLoading,
  saveFavorite,
}: Readonly<{
  hasFilters: boolean;
  filteredLinks: BrowserLink[];
  allLinks: BrowserLink[];
  favorites: boolean;
  setFavorites: Dispatch<SetStateAction<boolean>>;
  setSettingsTab: Dispatch<SetStateAction<SettingsTab>>;
  setView: Dispatch<SetStateAction<LocalView>>;
  clearFilters: () => void;
  category: string;
  setCategory: Dispatch<SetStateAction<string>>;
  setSubcategory: Dispatch<SetStateAction<string>>;
  groups: string[];
  subgroups: string[];
  subcategory: string;
  catalogError: boolean;
  reloadCatalog: () => void;
  catalogLoading: boolean;
  saveFavorite: (link: ReturnType<typeof directoryLinks>[number]) => void;
}>) {
  return (
    <section id="local-navigation" aria-label="导航站" className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 className="font-serif text-2xl font-bold tracking-wide text-foreground sm:text-[28px]">
            导航站
          </h2>
          <output aria-live="polite" aria-atomic="true" className="text-xs text-muted-foreground tabular-nums">
            {filteredLinks.length !== allLinks.length
              ? `${filteredLinks.length} / ${allLinks.length}`
              : allLinks.length}{' '}
            个网站
          </output>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={favorites ? 'secondary' : 'ghost'}
            size="sm"
            aria-pressed={favorites}
            onClick={() => setFavorites((value) => !value)}
            className={cn(
              'rounded-full text-xs',
              favorites ? 'text-primary' : 'text-muted-foreground hover:text-primary',
            )}
          >
            <UiIcon name={favorites ? 'starFill' : 'star'} className="size-3.5" />
            <span>{favorites ? '已收藏' : '收藏'}</span>
          </Button>
          <Separator orientation="vertical" className="h-4" />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSettingsTab('links');
              setView('settings');
            }}
            className="rounded-full text-xs text-primary"
          >
            <span>管理</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </header>

      {hasFilters ? (
        <div className="flex items-center">
          <Button
            type="button"
            variant="link"
            size="xs"
            onClick={clearFilters}
            className="h-auto px-0 text-xs text-primary"
          >
            清除筛选
          </Button>
        </div>
      ) : null}

      <div className="space-y-2.5">
        <nav
          aria-label="网站分类"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {groups.map((group) => (
            <button
              type="button"
              key={group}
              aria-pressed={category === group}
              onClick={() => {
                setCategory(group);
                setSubcategory('all');
              }}
              className={cn(
                'inline-flex min-h-9 shrink-0 items-center rounded-full px-4 py-1.5 text-[13px] transition',
                category === group
                  ? 'bg-primary font-semibold text-primary-foreground shadow-xs hover:bg-primary/90'
                  : 'border border-border/75 bg-card/80 font-medium text-[#42585c] hover:border-primary/35 hover:bg-secondary hover:text-primary',
              )}
            >
              {group}
            </button>
          ))}
        </nav>

        {subgroups.length > 0 && (
          <nav aria-label="网站子分类" className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <button
              type="button"
              aria-pressed={subcategory === 'all'}
              onClick={() => setSubcategory('all')}
              className={cn(
                'rounded-full border px-3 py-1 text-xs transition',
                subcategory === 'all'
                  ? 'border-primary/40 bg-secondary font-semibold text-primary'
                  : 'border-border/80 bg-card/80 text-muted-foreground hover:border-primary/35 hover:text-foreground',
              )}
            >
              全部{category}
            </button>
            {subgroups.map((sub) => (
              <button
                type="button"
                key={sub}
                aria-pressed={subcategory === sub}
                onClick={() => setSubcategory(sub)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs transition',
                  subcategory === sub
                    ? 'border-primary/40 bg-secondary font-semibold text-primary'
                    : 'border-border/80 bg-card/80 text-muted-foreground hover:border-primary/35 hover:text-foreground',
                )}
              >
                {sub}
              </button>
            ))}
          </nav>
        )}
      </div>

      {catalogError && (
        <output className="block rounded-lg border border-border border-l-4 border-l-[var(--status-warn-fg)] bg-[var(--status-warn-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warn-fg)]">
          公共目录暂时无法更新，本机网站和已加载内容仍可使用。{' '}
          <button
            type="button"
            onClick={reloadCatalog}
            className="font-semibold underline underline-offset-2"
          >
            重试
          </button>
        </output>
      )}

      {catalogLoading ? (
        <output className="block text-xs text-muted-foreground">正在更新网站目录…</output>
      ) : null}

      {filteredLinks.length === 0 ? (
        !catalogLoading && (
          <div
            id="directory-results"
            className="rounded-xl border border-border bg-muted/60 px-6 py-10 text-center"
          >
            <h3 className="text-base font-semibold text-foreground">
              {directoryEmptyHeading({ hasFilters, catalogError })}
            </h3>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {hasFilters ? '试试取消收藏筛选，或选择其他分类。' : '可以在设置中添加自己的常用网站。'}
            </p>
            <div className="mt-4">
              {hasFilters ? (
                <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                  清除筛选
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSettingsTab('links');
                    setView('settings');
                  }}
                >
                  添加个人网站
                </Button>
              )}
            </div>
          </div>
        )
      ) : (
        <ul
          id="directory-results"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {filteredLinks.map((link) => (
            <li
              key={link.id}
              className="group relative flex min-h-[88px] items-center rounded-xl border border-border/85 bg-card shadow-[0_1px_2px_rgba(25,43,48,0.03)] transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md"
            >
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                title={link.url}
                className="flex min-h-[88px] min-w-0 flex-1 items-center gap-3.5 py-3 pr-11 pl-3.5 text-foreground no-underline"
              >
                <SiteIcon
                  key={link.url}
                  url={link.url}
                  title={link.title}
                  faviconUrl={link.faviconUrl}
                />
                <span className="grid min-w-0 flex-1 gap-1">
                  <span className="flex items-center gap-1">
                    <span className="line-clamp-2 text-[15px] leading-snug font-semibold text-foreground transition group-hover:text-primary">
                      {link.title}
                    </span>
                    <ArrowUpRight
                      className="size-3.5 shrink-0 text-muted-foreground/0 transition group-hover:text-primary"
                      aria-hidden="true"
                    />
                  </span>
                  {link.description ? (
                    <span
                      className="line-clamp-1 text-xs text-muted-foreground"
                      title={link.description}
                    >
                      {link.description}
                    </span>
                  ) : null}
                  <span className="inline-flex w-fit max-w-full items-center truncate rounded-md bg-muted/80 px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {siteDomain(link.url)}
                  </span>
                </span>
              </a>
              <button
                type="button"
                aria-label={(link.favorite ? '取消收藏 ' : '收藏 ') + link.title}
                aria-pressed={link.favorite}
                title={link.favorite ? '取消收藏' : '收藏网站'}
                onClick={() => saveFavorite(link)}
                className={cn(
                  'absolute top-3 right-2.5 inline-flex size-8 items-center justify-center rounded-lg transition',
                  link.favorite
                    ? 'bg-secondary text-primary'
                    : 'text-muted-foreground/65 hover:bg-secondary hover:text-primary',
                )}
              >
                <UiIcon name={link.favorite ? 'starFill' : 'star'} className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function HomeModuleContent({
  section,
  openModule,
  store,
  fishingData,
  subscribeProgress,
  data,
}: Readonly<{
  section: HomeSection;
  openModule: OpenModule;
  store: ReturnType<typeof createLocalStore>;
  fishingData: ReturnType<typeof localFishingData>;
  subscribeProgress: (listener: () => void) => () => void;
  data: LocalData;
}>) {
  if (section === 'events') {
    return <HomeOfficialEvents onOpenCalendar={() => openModule('events')} />;
  }
  if (section === 'fishing') {
    return (
      <FishingBoard
        data={fishingData}
        subscribeProgress={subscribeProgress}
        initialRegion={data.configuration.region}
        embedded
        onOpenDetail={(selection) => openModule('fishing', selection)}
      />
    );
  }
  if (section === 'pvp') {
    return <PvpBoard onOpenDetail={() => openModule('pvp')} />;
  }
  if (section === 'market') {
    return (
      <MarketHome
        onOpenDetail={(query) =>
          openModule('market', undefined, undefined, query ? { marketQuery: query } : undefined)
        }
      />
    );
  }
  if (section === 'weather') {
    return (
      <WeatherHome
        onOpenDetail={(zoneId) =>
          openModule('weather', undefined, undefined, zoneId ? { weatherZoneId: zoneId } : undefined)
        }
      />
    );
  }
  if (section === 'housing') {
    return <HousingHome onOpen={() => openModule('housing')} />;
  }
  return <TodoBoard data={data} store={store} onExpand={() => openModule('notes')} />;
}

function ExpandedModuleContent({
  expanded,
  data,
  store,
  setExpanded,
  fishingData,
  subscribeProgress,
  setSettingsTab,
  setView,
  setDataSection,
}: Readonly<{
  expanded: {
    kind: LocalModuleKind;
    origin: ModuleOrigin;
    fishFilters?: FishDetailSelection;
    eventId?: string;
    marketQuery?: string;
    weatherZoneId?: number;
  };
  data: LocalData;
  store: ReturnType<typeof createLocalStore>;
  setExpanded: Dispatch<
    SetStateAction<{
      kind: LocalModuleKind;
      origin: ModuleOrigin;
      fishFilters?: FishDetailSelection;
      eventId?: string;
      marketQuery?: string;
      weatherZoneId?: number;
    } | null>
  >;
  fishingData: ReturnType<typeof localFishingData>;
  subscribeProgress: (listener: () => void) => () => void;
  setSettingsTab: Dispatch<SetStateAction<SettingsTab>>;
  setView: Dispatch<SetStateAction<LocalView>>;
  setDataSection: Dispatch<SetStateAction<DataSection>>;
}>) {
  if (expanded.kind === 'plan') return <TodoBoard data={data} store={store} expanded />;
  if (expanded.kind === 'events') {
    return (
      <PublicCalendarPage
        overlay
        {...(expanded.eventId ? { initialEventId: expanded.eventId } : {})}
        onBack={() => setExpanded(null)}
      />
    );
  }
  if (expanded.kind === 'fishing') {
    return (
      <FishingBoard
        data={fishingData}
        subscribeProgress={subscribeProgress}
        initialRegion={data.configuration.region}
        onNotificationSettings={() => {
          setExpanded(null);
          setSettingsTab('notifications');
          setView('settings');
        }}
        initialFilters={expanded.fishFilters}
        expanded
        onImport={() => {
          setExpanded(null);
          setDataSection('fish');
          setSettingsTab('data');
          setView('settings');
        }}
      />
    );
  }
  if (expanded.kind === 'pvp') return <PvpBoard expanded />;
  if (expanded.kind === 'market') {
    return (
      <Suspense fallback={<output className="block text-sm text-muted-foreground">正在打开市场…</output>}>
        <MarketBoard initialQuery={expanded.marketQuery ?? ''} />
      </Suspense>
    );
  }
  if (expanded.kind === 'weather') {
    return (
      <Suspense fallback={<output className="block text-sm text-muted-foreground">正在打开天气…</output>}>
        <WeatherBoard {...(expanded.weatherZoneId ? { initialZoneId: expanded.weatherZoneId } : {})} />
      </Suspense>
    );
  }
  if (expanded.kind === 'housing') {
    return (
      <Suspense fallback={<output className="block text-sm text-muted-foreground">正在打开房屋抽取…</output>}>
        <HousingBoard />
      </Suspense>
    );
  }
  return <TodoBoard data={data} store={store} expanded />;
}

function LocalMainContent({
  view,
  setView,
  data,
  error,
  settingsTab,
  dataSection,
  store,
  openAdmin,
  adminSession,
  setSettingsTab,
  enabledSections,
  siteSettings,
  openModule,
  fishingData,
  subscribeProgress,
  hasFilters,
  filteredLinks,
  allLinks,
  favorites,
  setFavorites,
  clearFilters,
  category,
  setCategory,
  setSubcategory,
  groups,
  subgroups,
  subcategory,
  catalogError,
  reloadCatalog,
  catalogLoading,
  saveFavorite,
}: Readonly<{
  view: LocalView;
  setView: Dispatch<SetStateAction<LocalView>>;
  data: LocalData | null;
  error: string | null;
  settingsTab: SettingsTab;
  dataSection: DataSection;
  store: ReturnType<typeof createLocalStore>;
  openAdmin: () => void;
  adminSession: ReturnType<typeof useCalendarAdminSession>;
  setSettingsTab: Dispatch<SetStateAction<SettingsTab>>;
  enabledSections: LocalData['configuration']['order'];
  siteSettings: ReturnType<typeof useSiteSettings>;
  openModule: OpenModule;
  fishingData: ReturnType<typeof localFishingData>;
  subscribeProgress: (listener: () => void) => () => void;
  hasFilters: boolean;
  filteredLinks: ReturnType<typeof directoryLinks>;
  allLinks: ReturnType<typeof directoryLinks>;
  favorites: boolean;
  setFavorites: Dispatch<SetStateAction<boolean>>;
  clearFilters: () => void;
  category: string;
  setCategory: Dispatch<SetStateAction<string>>;
  setSubcategory: Dispatch<SetStateAction<string>>;
  groups: string[];
  subgroups: string[];
  subcategory: string;
  catalogError: boolean;
  reloadCatalog: () => void;
  catalogLoading: boolean;
  saveFavorite: (link: ReturnType<typeof directoryLinks>[number]) => void;
}>) {
  if (view === 'admin') {
    return (
      <Suspense fallback={<output className="block text-sm text-muted-foreground">正在打开站点后台…</output>}>
        <SiteAdminPage onClose={() => setView('settings')} />
      </Suspense>
    );
  }
  if (!data) {
    if (error) {
      return (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-[var(--status-danger-bg)] px-4 py-3 text-sm text-[var(--status-danger-fg)]">
          本机数据读取失败。
          <Button type="button" variant="link" size="sm" onClick={() => window.location.reload()}>
            重试
          </Button>
        </p>
      );
    }
    return <output className="block text-sm text-muted-foreground">正在读取…</output>;
  }
  if (view === 'settings') {
    return (
      <LocalSettings
        key={settingsTab + dataSection}
        initialTab={settingsTab}
        initialDataSection={dataSection}
        store={store}
        data={data}
        onSaved={() => {}}
        onAdmin={openAdmin}
        adminAuthenticated={adminSession.authenticated}
      />
    );
  }

  return (
    <div className="space-y-7">
      <HomeLiveStrip onOpenTool={(section) => openModule(section)} />

      <section aria-label="功能模块" className="space-y-4">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <h2 className="font-serif text-2xl font-bold tracking-wide text-foreground sm:text-[28px]">
              常用功能
            </h2>
            <span className="hidden text-xs text-muted-foreground sm:inline">
              实时追踪国服活动、鱼窗与常用工具
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSettingsTab('home');
              setView('settings');
            }}
            className="rounded-full bg-card/85 text-xs text-primary"
          >
            <span>自定义模块</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Button>
        </header>

        <ModuleGrid
          identity={enabledSections.join(',')}
          mode={siteSettings.presentation?.home.layout ?? 'auto'}
          wideSections={data.configuration.fullWidth ?? []}
        >
          {enabledSections.length === 0 ? (
            <div className="col-span-full rounded-xl border border-dashed border-border bg-muted/40 p-6 text-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSettingsTab('home');
                  setView('settings');
                }}
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>启用功能模块</span>
              </Button>
            </div>
          ) : (
            enabledSections.map((section) => (
              <div
                className="local-dashboard__module min-w-0"
                key={section}
                data-module={section}
              >
                <HomeModuleContent
                  {...{ section, openModule, store, fishingData, subscribeProgress, data }}
                />
              </div>
            ))
          )}
        </ModuleGrid>
      </section>

      <Separator />

      <DirectorySection
        {...{
          hasFilters,
          filteredLinks,
          allLinks,
          favorites,
          setFavorites,
          setSettingsTab,
          setView,
          clearFilters,
          category,
          setCategory,
          setSubcategory,
          groups,
          subgroups,
          subcategory,
          catalogError,
          reloadCatalog,
          catalogLoading,
          saveFavorite,
        }}
      />
    </div>
  );
}

export function LocalApp() {
  const [store] = useState(() => createLocalStore());
  const subscribeProgress = useCallback((listener: () => void) => store.subscribe(listener), [store]);
  const fishingData = useMemo(() => localFishingData(store), [store]);
  const [data, setData] = useState<LocalData | null>(null);
  const { catalog, catalogError, catalogLoading, reloadCatalog } = useNavigationCatalog();
  const [error, setError] = useState<string | null>(null);
  const [fishEntry, setFishEntry] = useState(() => parseFishLink(location.search));
  const handledFishEntry = useRef('');

  useEffect(() => {
    const changed = () => {
      handledFishEntry.current = '';
      setFishEntry(parseFishLink(location.search));
    };
    window.addEventListener('popstate', changed);
    return () => window.removeEventListener('popstate', changed);
  }, []);

  const notificationEntry = ['notifications', 'reminders'].includes(
    new URLSearchParams(location.search).get('view') ?? '',
  );
  const [view, setView] = useState<LocalView>(notificationEntry ? 'settings' : 'home');
  const [expanded, setExpanded] = useState<null | {
    kind: LocalModuleKind;
    origin: ModuleOrigin;
    fishFilters?: FishDetailSelection;
    eventId?: string;
    marketQuery?: string;
    weatherZoneId?: number;
  }>(null);

  const openModule = useCallback(
    (
      kind: LocalModuleKind,
      fishFilters?: FishDetailSelection,
      eventId?: string,
      detail?: { marketQuery?: string; weatherZoneId?: number },
    ) => {
      const active = moduleReturnFocus();
      const source = active?.closest('#global-search-results')
        ? active
        : document.querySelector<HTMLElement>(`[data-module="${kind}"]`);
      const { top, left, width, height } = source?.getBoundingClientRect() ?? {
        top: 80,
        left: window.innerWidth / 2,
        width: 0,
        height: 0,
      };
      setExpanded({
        kind,
        origin: {
          rect: { top, left, width, height },
          ...(source ? { element: source } : {}),
          returnFocus: active?.closest('[role="dialog"],dialog')
            ? document.querySelector<HTMLElement>('button[aria-label="全站搜索"]')
            : active,
        },
        ...(fishFilters ? { fishFilters } : {}),
        ...(eventId ? { eventId } : {}),
        ...(detail?.marketQuery ? { marketQuery: detail.marketQuery } : {}),
        ...(detail?.weatherZoneId ? { weatherZoneId: detail.weatherZoneId } : {}),
      });
    },
    [],
  );

  const dataReady = data !== null;
  useEffect(() => {
    if (!dataReady || !fishEntry) return;
    const key = JSON.stringify(fishEntry);
    if (handledFishEntry.current === key) return;
    handledFishEntry.current = key;
    setView('home');
    openModule('fishing', {
      ...fishEntry,
      view: 'all',
      kind: 'all',
      text: '',
      hideCaught: false,
      windowHours: 24,
    });
  }, [dataReady, fishEntry, openModule]);

  const [settingsTab, setSettingsTab] = useState<SettingsTab>(
    notificationEntry ? 'notifications' : 'home',
  );
  const [dataSection, setDataSection] = useState<DataSection>('sync');
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  const openFish = (target: FishSearchTarget) => {
    setView('home');
    openModule('fishing', {
      ...target,
      view: 'all',
      kind: 'all',
      text: '',
      hideCaught: false,
      windowHours: 24,
    });
  };
  const openEvent = (id: string) => {
    setView('home');
    openModule('events', undefined, id);
  };
  const openFeature = (target: FeatureTarget) => {
    if (target === 'notes' || target === 'plan') {
      openModule('notes');
      return;
    }
    if (target === 'sync' || target === 'backup' || target === 'notifications') {
      setSearchOpen(false);
      setExpanded(null);
      setSettingsTab(target === 'notifications' ? 'notifications' : 'data');
      if (target === 'sync' || target === 'backup') setDataSection(target);
      setView('settings');
    } else {
      openModule(target);
    }
  };

  useEffect(() => startLocalNotifications(store), [store]);
  useEffect(() => startFishcakeSync(store), [store]);
  useEffect(() => startAutomaticSync(store), [store]);

  const [selectedCategory, setSelectedCategory] = useState('');
  const [subcategory, setSubcategory] = useState('all');
  const siteSettings = useSiteSettings();
  const adminSession = useCalendarAdminSession();
  const openAdmin = () => setView('admin');

  useEffect(() => {
    document.title = siteSettings.siteName;
  }, [siteSettings.siteName]);

  const [favorites, setFavorites] = useState(false);

  const showSearch = useCallback(() => {
    setSearchOpen(true);
    requestAnimationFrame(() => {
      const input = searchRef.current;
      if (
        !input?.isConnected ||
        document.querySelector('[role="dialog"],dialog[open]') ||
        document.activeElement?.closest('#global-search-results')
      ) {
        return;
      }
      input.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: 'auto' });
    });
  }, []);

  const closeSearch = () => {
    searchRef.current?.focus({ preventScroll: true });
    setSearchOpen(false);
  };

  const focusSearchResult = () => {
    const first = document.querySelector<HTMLElement>('#global-search-results [data-search-result]');
    if (first) {
      first.focus();
    } else {
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('#global-search-results [data-search-result]')?.focus(),
      );
    }
  };

  useEffect(() => {
    let alive = true;
    let revision = -1;
    const refresh = () => {
      void store
        .read()
        .then((next) => {
          if (alive && next.revision >= revision) {
            revision = next.revision;
            setData(next);
            setError(null);
          }
        })
        .catch((cause: unknown) => {
          if (alive) {
            setError(cause instanceof Error ? cause.message : '读取本机数据失败');
          }
        });
    };
    refresh();
    const unsubscribe = store.subscribe(refresh);
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [store]);

  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.isComposing ||
        event.defaultPrevented ||
        document.querySelector('[role="dialog"],dialog[open]')
      ) {
        return;
      }
      const editing =
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          Boolean(
            event.target.closest(
              'input,textarea,select,[contenteditable]:not([contenteditable="false"])',
            ),
          ));
      if (
        ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') ||
        (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !editing)
      ) {
        event.preventDefault();
        showSearch();
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [showSearch]);

  const allLinks = useMemo(
    () =>
      directoryLinks(catalog, data?.links ?? []).map((link) => ({
        ...link,
        category: resolveDirectoryCategory(
          link.category,
          siteSettings.presentation?.categoryAliases,
        ),
      })),
    [catalog, data, siteSettings.presentation?.categoryAliases],
  );
  const links = useMemo(
    () => allLinks.filter((link) => !favorites || link.favorite),
    [allLinks, favorites],
  );
  const taxonomy = siteSettings.presentation?.categories ?? DEFAULT_CATEGORIES;
  const groups = useMemo(() => {
    const names = new Set(allLinks.map((link) => splitDirectoryCategory(link.category).main));
    return [...taxonomy.map((group) => group.name).filter((name) => names.delete(name)), ...names];
  }, [allLinks, taxonomy]);
  const category = groups.includes(selectedCategory) ? selectedCategory : (groups[0] ?? '');
  const subgroups = useMemo(
    () =>
      [
        ...new Set(
          allLinks
            .filter((link) => splitDirectoryCategory(link.category).main === category)
            .map((link) => splitDirectoryCategory(link.category).sub)
            .filter(Boolean),
        ),
      ].sort((a, b) => {
        const order = taxonomy.find((g) => g.name === category)?.children ?? [];
        return (order.includes(a) ? order.indexOf(a) : 100) - (order.includes(b) ? order.indexOf(b) : 100);
      }),
    [category, allLinks, taxonomy],
  );
  const filteredLinks = useMemo(
    () =>
      links.filter((link) => {
        const group = splitDirectoryCategory(link.category);
        return group.main === category && (subcategory === 'all' || group.sub === subcategory);
      }),
    [links, category, subcategory],
  );
  const hasFilters = Boolean(favorites || subcategory !== 'all');
  const clearFilters = () => {
    setSubcategory('all');
    setFavorites(false);
  };

  const sectionOrder = withHomeModules(
    data &&
      (data.configuration.orderCustomized ||
        data.configuration.order.join(',') !== 'events,fishing,pvp,notes')
      ? data.configuration.order
      : (siteSettings.presentation?.home.order ?? data?.configuration.order ?? []),
  );
  const enabledSections = sectionOrder.filter(
    (section) =>
      (data?.configuration.visible[section] ?? true) &&
      (siteSettings.presentation?.home.enabled[section] ?? true) &&
      (section !== 'events' || siteSettings.homeCalendarEnabled),
  );
  const housing = useHousingState(
    data !== null && view === 'home' && enabledSections.includes('housing'),
    expanded?.kind === 'housing' && view !== 'admin',
  );

  const saveFavorite = (link: (typeof links)[number]) => {
    void store
      .change((document) => {
        const old = document.data.links.find(
          (item) => canonicalNavUrl(item.url) === canonicalNavUrl(link.url),
        );
        if (old) {
          old.favorite = !old.favorite;
        } else {
          document.data.links.push({
            id: crypto.randomUUID(),
            title: link.title,
            url: link.url,
            category: link.category,
            categoryCustomized: link.personal,
            description: link.description ?? '',
            ...(link.faviconUrl ? { faviconUrl: link.faviconUrl } : {}),
            favorite: true,
          });
        }
      })
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : '本机保存失败'));
  };

  return (
    <HousingContext.Provider value={housing}>
      <div className="local-app hub-canvas min-h-screen text-foreground">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-primary-foreground"
        >
          跳转到主要内容
        </a>
        <LocalHeader
          {...{
            setView,
            view,
            siteSettings,
            setSearchOpen,
            focusSearchResult,
            searchOpen,
            showSearch,
            searchRef,
            search,
            setSearch,
            closeSearch,
            data,
            openModule,
          }}
        />
        <PwaStatusBar localMode />
        <main
          id="main-content"
          className="mx-auto w-full max-w-[1320px] px-4 py-7 pb-16 outline-none sm:px-8"
          tabIndex={-1}
        >
          {data && searchOpen ? (
            <GlobalSearch
              query={search}
              links={allLinks}
              linksLoading={catalogLoading}
              linksError={catalogError}
              onRetryLinks={reloadCatalog}
              initialRegion={data.configuration.region}
              onFish={openFish}
              onEvent={openEvent}
              onFeature={openFeature}
              onClose={closeSearch}
            />
          ) : null}

          {siteSettings.announcementEnabled && siteSettings.announcement.trim() ? (
            <aside
              aria-label="站点公告"
              className="mb-6 rounded-xl border border-border border-l-4 border-l-primary bg-secondary/60 px-4 py-3 text-sm text-foreground"
            >
              {siteSettings.announcement}
            </aside>
          ) : null}

          {error ? (
            <p
              role="alert"
              className="mb-6 rounded-lg border border-destructive/40 bg-[var(--status-danger-bg)] px-4 py-2.5 text-sm text-[var(--status-danger-fg)]"
            >
              {error}
            </p>
          ) : null}

          <LocalMainContent
            setCategory={setSelectedCategory}
            {...{
              view,
              setView,
              data,
              error,
              settingsTab,
              dataSection,
              store,
              openAdmin,
              adminSession,
              setSettingsTab,
              enabledSections,
              siteSettings,
              openModule,
              fishingData,
              subscribeProgress,
              hasFilters,
              filteredLinks,
              allLinks,
              favorites,
              setFavorites,
              clearFilters,
              category,
              setSubcategory,
              groups,
              subgroups,
              subcategory,
              catalogError,
              reloadCatalog,
              catalogLoading,
              saveFavorite,
            }}
          />
        </main>

        {expanded && data && view !== 'admin' ? (
          <LocalModuleOverlay
            key={
              expanded.kind +
              ':' +
              String(expanded.fishFilters?.fishId ?? '') +
              ':' +
              String(expanded.fishFilters?.windowStartsAt ?? '') +
              ':' +
              String(expanded.eventId ?? '')
            }
            title={
              {
                events: '国服活动',
                fishing: '钓鱼',
                pvp: 'PVP 战场',
                notes: '我的待办',
                plan: '我的待办',
                market: '市场行情',
                weather: '时间与天气',
                housing: '房屋抽取',
              }[expanded.kind]
            }
            origin={expanded.origin}
            onClose={() => setExpanded(null)}
          >
            <ExpandedModuleContent
              {...{
                expanded,
                data,
                store,
                setExpanded,
                fishingData,
                subscribeProgress,
                setSettingsTab,
                setView,
                setDataSection,
              }}
            />
          </LocalModuleOverlay>
        ) : null}
      </div>
    </HousingContext.Provider>
  );
}
