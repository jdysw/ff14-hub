import { useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { ArrowUpRight, Fish } from 'lucide-react';
import {
  eorzeaTime,
  fishProgressResponseSchema,
  type FishProgress,
  type FishProgressField,
  type FishRegion,
} from '@ff14-hub/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import { GAME_DATA_CHANGED, gameDataSource } from '../admin/game-data';
import { UiIcon } from '../local/UiIcon';
import { registerPrivateDraftSource } from '../pwa/draft-registry';
import { type CatalogFish, type FishingCatalog } from './catalog';
import { fishCountdown as duration } from './countdown';
import type { FishingData } from './data';
import { FishReminderPanel } from './FishReminderPanel';
import { windowState, type FishForecast } from './forecast';
import { nextFishingWindowRefresh, subscribeFishingForecast } from './forecast-session';

const localTime = (ms: number) =>
  new Date(ms).toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
const windowDate = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const windowClock = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const windowDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function WindowPeriod({
  window,
}: Readonly<{
  window: { startsAtUtcMs: number; endsAtUtcMs: number; unrestricted?: boolean } | null;
}>) {
  if (!window || window.unrestricted) return null;
  const start = windowDate.format(window.startsAtUtcMs);
  const end = (
    windowDay.format(window.startsAtUtcMs) === windowDay.format(window.endsAtUtcMs)
      ? windowClock
      : windowDate
  ).format(window.endsAtUtcMs);
  return (
    <span
      className="block text-[11px] text-muted-foreground tabular-nums"
      title="北京时间"
      aria-label={`北京时间 ${start} 至 ${end}`}
    >
      <time dateTime={new Date(window.startsAtUtcMs).toISOString()}>{start}</time>
      <span aria-hidden="true">–</span>
      <time dateTime={new Date(window.endsAtUtcMs).toISOString()}>{end}</time>
    </span>
  );
}

const etTime = (hour: number) => {
  const minutes = Math.round(hour * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};
const kindLabel = { normal: '普通鱼', big: '鱼王', legendary: '鱼皇' };
const tugLabel: Record<string, string> = { light: '轻竿 !', medium: '中竿 !!', heavy: '重竿 !!!' };
const hookLabel: Record<string, string> = { Precision: '精准提钩', Powerful: '强力提钩' };
const auditStatus = {
  checked: '可比资料已核对',
  partial: '部分条件资料待补',
  'single-source': '社区条件资料待补',
  conflict: '存在待处理的来源差异',
};

type View = 'windows' | 'all' | 'pinned' | 'followed';
type WindowPhase = 'open' | 'upcoming' | 'always';
type Method = 'all' | 'rod' | 'spear' | 'ocean';
type SearchField = 'name' | 'location' | 'bait' | 'all';
type HomeView = 'open' | 'upcoming' | 'followed';
type WindowHours = 6 | 24 | 72 | 168;

function fishScopeDescription(view: View, phase: WindowPhase, hours: WindowHours): string {
  if (view === 'windows') {
    if (phase === 'open') return '只显示此刻有时限的竿钓窗口，按剩余时间排序。';
    if (phase === 'upcoming') {
      return `显示未来 ${hours} 小时内开始的竿钓窗口，按开始时间排序；已开放的鱼可查看下一次窗口。`;
    }
    return '这些鱼没有已知时间或天气限制，仍需满足鱼饵、鱼识及任务条件。';
  }
  if (view === 'all') {
    return '查看完整目录与获取资料，包含海钓、刺鱼、任务条目和暂无预测规则的鱼。';
  }
  if (view === 'pinned') return '仅显示已收藏的鱼；下方筛选仍然生效。';
  return '已收藏或设置提醒的鱼都会显示，包含已钓获；下方筛选仍然生效。';
}

function homeEmptyDescription(homeView: HomeView, windowHours: number): string {
  if (homeView === 'open') return '可以看看下一场，或调整筛选条件。';
  if (homeView === 'upcoming') return `未来 ${windowHours} 小时内暂无结果，可以调整筛选条件。`;
  return '在完整鱼窗中收藏鱼类或设置提醒，即可集中查看。';
}

function homeWindowCountdown(
  homeView: HomeView,
  state: ReturnType<typeof windowState>,
  window: ReturnType<typeof windowState>['open'],
  now: number,
): string {
  if (!window) return state.always ? '时间天气不限' : '查看完整信息';
  const upcoming = homeView === 'upcoming' || !state.open;
  const timestamp = upcoming ? window.startsAtUtcMs : window.endsAtUtcMs;
  return `${duration(timestamp - now)} ${upcoming ? '后开始' : '后结束'}`;
}

function windowCountdown(state: ReturnType<typeof windowState>, now: number): string {
  if (state.open) return `${duration(state.open.endsAtUtcMs - now)}后关闭`;
  if (state.next) return `${duration(state.next.startsAtUtcMs - now)}后开放`;
  if (state.always) return '无已知时间 / 天气限制';
  return '可展开查看已有资料';
}

function evidenceDescription(fish: CatalogFish): string {
  const locations = fish.acquisitionContext?.locations ?? [];
  if (locations.some((s) => s.evidence === 'community-record')) {
    return '部分地点来自 Teamcraft 获取记录。';
  }
  if (locations.every((s) => s.evidence === 'corroborated')) {
    return '地点已对照游戏表与 Teamcraft。';
  }
  return '地点见游戏表；部分地点尚缺社区记录佐证。';
}

function fishFallbackAdvice(fish: CatalogFish, state: ReturnType<typeof windowState>): string {
  if (fish.acquisitionContext) return '请按对应任务或专项内容的获取条件查看。';
  if (fish.method === 'ocean') return '海钓请结合本页条件与航次查看。';
  if (fish.method === 'spear') return '刺鱼请结合本页鱼影触发和鱼识条件查看。';
  if (state.always) return '资料未标注时间和天气限制，仍需满足鱼饵、任务等要求。';
  return '尚无可靠预测规则；不会把资料缺失显示为全天可钓。';
}

function fishSearchPlaceholder(field: SearchField): string {
  if (field === 'name') return '输入鱼名或别名';
  if (field === 'location') return '输入钓场或地区';
  if (field === 'bait') return '输入鱼饵名称';
  return '输入鱼名、地点或鱼饵';
}

function fishWindowStatus(
  fish: CatalogFish,
  state: ReturnType<typeof windowState>,
  ready: boolean,
  hours: number,
): string {
  if (fish.acquisitionContext && !fish.rule) return '专项获取 · 查看资料';
  if (fish.method === 'ocean') return '海钓 · 查看航次条件';
  if (fish.method === 'spear') return '刺鱼 · 查看鱼影条件';
  if (fish.rule && !ready) return '正在计算';
  if (state.open) return state.open.candidateOnly ? '候选窗口中' : '时间天气匹配';
  if (state.always) return '时间天气不限';
  if (state.next) return state.next.candidateOnly ? '后续候选' : '即将匹配';
  if (state.unknown) return '窗口资料待补';
  return `${hours} 小时内暂无窗口`;
}

export function fishBoardSummary(
  ready: boolean,
  view: View,
  phase: WindowPhase,
  hours: WindowHours,
  count: number,
): string {
  if (!ready) return '正在计算完整目录的鱼窗…';
  if (view !== 'windows') return `找到 ${count} 条记录`;
  let label = '时间天气不限';
  if (phase === 'open') label = '开放中';
  else if (phase === 'upcoming') label = `未来 ${hours} 小时内开放`;
  return `${label} · ${count} 种鱼`;
}

export const HOME_FISH_PREVIEW_LIMIT = 5;

export interface FishDetailSelection {
  readonly region: FishRegion;
  readonly view: View;
  readonly kind: string;
  readonly text: string;
  readonly hideCaught: boolean;
  readonly windowHours: WindowHours;
  readonly fishId?: number;
  readonly windowStartsAt?: number;
  readonly windowPhase?: WindowPhase;
  readonly method?: Method;
  readonly searchField?: SearchField;
}

interface FishingBoardProps {
  subscribeProgress?: (listener: () => void) => () => void;
  onNotificationSettings?: () => void;
  data: FishingData;
  initialRegion?: FishRegion;
  hours?: number;
  compact?: boolean;
  embedded?: boolean;
  expanded?: boolean;
  initialFilters?: FishDetailSelection | undefined;
  onOpenDetail?: (selection: FishDetailSelection) => void;
  onReady?: () => void;
  onError?: ((error: unknown) => void) | undefined;
  onConnect?: () => void;
  onImport?: () => void;
}

export function FishingBoard(props: Readonly<FishingBoardProps>) {
  const [region, setRegion] = useState(props.initialFilters?.region ?? props.initialRegion ?? 'cn');
  const [reload, setReload] = useState(0);
  return (
    <FishingBoardSession
      key={`${region}:${reload}:${Boolean(props.data.readProgress) + ':' + Boolean(props.data.saveProgress)}`}
      {...props}
      region={region}
      onRegion={setRegion}
      onReload={() => setReload((n) => n + 1)}
    />
  );
}

function useFishingBoardSessionState({
  data,
  region,
  hours = 168,
  compact = false,
  embedded = false,
  expanded = false,
  initialFilters,
  onOpenDetail,
  onReady,
  onError,
  onConnect,
  onImport,
  onRegion,
  onReload,
  subscribeProgress,
  onNotificationSettings,
}: FishingBoardProps & {
  region: FishRegion;
  onRegion: (region: FishRegion) => void;
  onReload: () => void;
}) {
  const [catalog, setCatalog] = useState<FishingCatalog | null>(null);
  const [forecasts, setForecasts] = useState<FishForecast[] | null>(null);
  const [fields, setFields] = useState<FishProgress[]>([]);
  const [view, setView] = useState<View>(
    initialFilters?.view === 'pinned' ? 'followed' : (initialFilters?.view ?? 'windows'),
  );
  const [homeView, setHomeView] = useState<HomeView>('open');
  const [windowPhase, setWindowPhase] = useState<WindowPhase>(
    initialFilters?.windowPhase ?? 'open',
  );
  const [kind, setKind] = useState(initialFilters?.kind ?? (embedded ? 'rare' : 'all'));
  const [method, setMethod] = useState<Method>(initialFilters?.method ?? 'all');
  const [text, setText] = useState(initialFilters?.text ?? '');
  const [searchField, setSearchField] = useState<SearchField>(
    initialFilters?.searchField ?? 'name',
  );
  const [targetId, setTargetId] = useState<number | null>(initialFilters?.fishId ?? null);
  const [reminderFish, setReminderFish] = useState<CatalogFish | null>(null);
  const [undo, setUndo] = useState<{
    fish: CatalogFish;
    value: boolean;
    revision: number;
    operationId: string;
    expiresAt: number;
  } | null>(null);
  const [feedback, setFeedback] = useState('');
  const offerUndo = useRef(true);
  const mutationInFlight = useRef(false);
  const undoChecking = useRef(false);
  const [hideCaught, setHideCaught] = useState(
    initialFilters?.hideCaught ?? (embedded && Boolean(data.readProgress)),
  );
  const [windowHours, setWindowHours] = useState<WindowHours>(initialFilters?.windowHours ?? 24);
  const [homeFiltersOpen, setHomeFiltersOpen] = useState(false);
  const homeFilterId = useId();
  const [limit, setLimit] = useState(compact ? 6 : 30);
  const [now, setNow] = useState(() => Date.now());
  const [windowAsOf, setWindowAsOf] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    fishId: number;
    field: FishProgressField;
    value: boolean;
    expectedRevision: number;
    operationId: string;
  } | null>(null);
  const pendingIntent = useRef<typeof pending>(null);
  useEffect(() => registerPrivateDraftSource(() => pendingIntent.current !== null), []);
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const progressWatermark = useRef(-1);
  const [progressReady, setProgressReady] = useState(false);
  const callbacks = useRef({ onReady, onError });
  useEffect(() => {
    callbacks.current = { onReady, onError };
  });
  const canEdit = Boolean(data.saveProgress);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void data
        .loadCatalog(region)
        .then((value) => {
          if (alive) {
            setCatalog(value);
            callbacks.current.onReady?.();
          }
        })
        .catch((cause: unknown) => {
          if (alive) {
            setError('鱼类目录加载失败，请重试。');
            callbacks.current.onError?.(cause);
          }
        });
    };
    load();
    window.addEventListener(GAME_DATA_CHANGED, load);
    return () => {
      alive = false;
      window.removeEventListener(GAME_DATA_CHANGED, load);
    };
  }, [data, region]);

  useEffect(() => {
    if (!catalog) return;
    let active = true;
    const stop = subscribeFishingForecast(catalog, region, hours, (message) => {
      if (!active) return;
      if (message.forecasts) {
        setForecasts(message.forecasts);
        setWindowAsOf(Date.now());
        setError(null);
      }
      if (message.error) setError(message.error);
    });
    return () => {
      active = false;
      stop();
    };
  }, [catalog, region, hours]);

  useEffect(() => {
    if (!forecasts) return;
    let timer: number;
    const schedule = () => {
      const current = Date.now();
      timer = window.setTimeout(
        () => {
          setWindowAsOf(Date.now());
          schedule();
        },
        Math.max(1, nextFishingWindowRefresh(current, forecasts) - current + 1),
      );
    };
    const resume = () => {
      if (document.visibilityState === 'hidden') return;
      window.clearTimeout(timer);
      setWindowAsOf(Date.now());
      schedule();
    };
    schedule();
    document.addEventListener('visibilitychange', resume);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [forecasts]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const current = ++generation.current;
    let alive = true;
    progressWatermark.current = -1;
    if (!data.readProgress) {
      return () => {
        alive = false;
      };
    }
    const load = async () => {
      try {
        const result = fishProgressResponseSchema.parse(await data.readProgress!(region));
        if (alive && current === generation.current && result.watermark >= progressWatermark.current) {
          progressWatermark.current = result.watermark;
          setFields(result.fields);
          setProgressReady(true);
          if (pendingIntent.current === null) setProgressError(null);
        }
      } catch {
        if (alive) setProgressError('个人进度未能读取；暂时禁止修改，请刷新重试。');
      }
    };
    void load();
    const timer = window.setInterval(() => {
      void load();
    }, 30000);
    const unsubscribe = subscribeProgress?.(() => {
      void load();
    });
    return () => {
      alive = false;
      window.clearInterval(timer);
      unsubscribe?.();
    };
  }, [data, region, subscribeProgress]);

  const flags = useMemo(
    () => new Map(fields.map((field) => [`${field.fishId}:${field.field}`, field])),
    [fields],
  );
  const forecastsById = useMemo(
    () => new Map((forecasts ?? []).map((item) => [item.id, item])),
    [forecasts],
  );
  const query = text.trim().toLocaleLowerCase();
  const following = (embedded && homeView === 'followed') || view === 'followed';
  let selectedPhase: WindowPhase | null = null;
  if (embedded) {
    if (homeView !== 'followed') selectedPhase = homeView;
  } else if (view === 'windows') {
    selectedPhase = windowPhase;
  }

  const visible = useMemo(() => {
    return (catalog?.fish ?? [])
      .filter((fish) => {
        const state = windowState(fish, forecastsById.get(fish.id), windowAsOf);
        return (
          fishMatchesKind(fish, kind, embedded, following) &&
          (targetId === null || fish.id === targetId) &&
          (view === 'windows' || method === 'all' || fish.method === method) &&
          (!query ||
            fishSearchValues(fish, searchField).join(' ').toLocaleLowerCase().includes(query)) &&
          (view !== 'pinned' || flags.get(`${fish.id}:pinned`)?.value === true) &&
          (!following ||
            flags.get(`${fish.id}:pinned`)?.value === true ||
            flags.get(`${fish.id}:alarm`)?.value === true) &&
          ((embedded && following) ||
            !hideCaught ||
            flags.get(`${fish.id}:caught`)?.value !== true) &&
          fishMatchesWindow(fish, state, { following, view, selectedPhase, windowHours, windowAsOf })
        );
      })
      .sort((a, b) => {
        const first = windowState(a, forecastsById.get(a.id), windowAsOf);
        const second = windowState(b, forecastsById.get(b.id), windowAsOf);
        return (
          (selectedPhase === 'upcoming'
            ? (first.next?.startsAtUtcMs ?? Infinity) - (second.next?.startsAtUtcMs ?? Infinity)
            : first.sort - second.sort) || a.id - b.id
        );
      });
  }, [
    catalog,
    forecastsById,
    windowAsOf,
    kind,
    method,
    query,
    searchField,
    view,
    flags,
    hideCaught,
    embedded,
    windowHours,
    targetId,
    following,
    selectedPhase,
  ]);

  const changeFilter = (action: () => void) => {
    action();
    setLimit(compact ? 6 : 30);
  };

  const write = async (
    fish: CatalogFish,
    field: FishProgressField,
    forced?: { value: boolean; expectedRevision: number; operationId?: string; undo?: boolean },
  ): Promise<boolean> => {
    if (
      !canEdit ||
      !progressReady ||
      busy ||
      mutationInFlight.current ||
      (undoChecking.current && !forced?.undo) ||
      (progressError && !pending)
    ) {
      return false;
    }
    mutationInFlight.current = true;
    const intent = pending ?? {
      fishId: fish.id,
      field,
      value: forced?.value ?? !(flags.get(`${fish.id}:${field}`)?.value ?? false),
      expectedRevision:
        forced?.expectedRevision ?? flags.get(`${fish.id}:${field}`)?.revision ?? 0,
      operationId: forced?.operationId ?? crypto.randomUUID(),
    };
    if (!pending) offerUndo.current = field === 'caught' && !forced?.undo;
    const current = generation.current;
    setBusy(true);
    setPending(intent);
    pendingIntent.current = intent;
    try {
      await data.saveProgress!({ ...intent, region });
      const fresh = fishProgressResponseSchema.parse(await data.readProgress!(region));
      if (current === generation.current && fresh.watermark >= progressWatermark.current) {
        progressWatermark.current = fresh.watermark;
        setFields(fresh.fields);
        setPending(null);
        pendingIntent.current = null;
        setProgressError(null);
        const saved = fresh.fields.find(
          (f) => f.fishId === intent.fishId && f.field === intent.field,
        );
        if (
          offerUndo.current &&
          saved?.value === intent.value &&
          saved.revision === intent.expectedRevision + 1
        ) {
          setUndo({
            fish,
            value: !intent.value,
            revision: saved.revision,
            operationId: crypto.randomUUID(),
            expiresAt: Date.now() + 15000,
          });
        } else if (field === 'caught') {
          setUndo(null);
        }
        setFeedback(fishProgressFeedback({ field, intent, offerUndo, fish }));
        return true;
      }
      return false;
    } catch {
      if (current === generation.current) {
        setProgressError('标记未保存。你的选择已保留，可重试或重新读取最新进度。');
      }
      return false;
    } finally {
      mutationInFlight.current = false;
      if (current === generation.current) setBusy(false);
    }
  };

  const openDetail = (overrides: Partial<FishDetailSelection> = {}) => {
    onOpenDetail?.({
      region,
      view: embedded && following ? 'followed' : view,
      kind: embedded && following ? 'all' : kind,
      method,
      searchField,
      text,
      hideCaught: embedded && following ? false : hideCaught,
      windowHours,
      ...(selectedPhase && overrides.view !== 'all' && overrides.view !== 'followed'
        ? { windowPhase: selectedPhase }
        : {}),
      ...overrides,
    });
  };

  const displayed = expanded ? visible : visible.slice(0, limit);
  const homePreview = visible.slice(0, HOME_FISH_PREVIEW_LIMIT);
  const et = eorzeaTime(now);

  const undoNotice = (
    <output className="flex items-center justify-between gap-2 rounded-lg bg-secondary/75 px-3 py-1.5 text-xs text-foreground">
      <span>{feedback}</span>
      {undo && undo.expiresAt > now ? (
        <Button
          type="button"
          variant="link"
          size="xs"
          disabled={busy || pending !== null}
          className="h-auto p-0 text-primary"
          onClick={() => {
            if (undoChecking.current || mutationInFlight.current) return;
            undoChecking.current = true;
            void (async () => {
              try {
                const fresh = fishProgressResponseSchema.parse(await data.readProgress!(region));
                const saved = fresh.fields.find(
                  (f) => f.fishId === undo.fish.id && f.field === 'caught',
                );
                if (saved?.revision !== undo.revision || saved.value === undo.value) {
                  setUndo(null);
                  setFeedback('这条鱼已被其他页面或同步更新，未覆盖新记录。');
                  return;
                }
                await write(undo.fish, 'caught', {
                  value: undo.value,
                  expectedRevision: undo.revision,
                  operationId: undo.operationId,
                  undo: true,
                });
              } catch {
                setFeedback('最新进度暂时无法读取，请重试撤销。');
              } finally {
                undoChecking.current = false;
              }
            })();
          }}
        >
          撤销
        </Button>
      ) : null}
    </output>
  );

  const resetFishFilters = (keepSearch: boolean) => {
    setTargetId(null);
    if (!keepSearch) setText('');
    setKind('all');
    setMethod('all');
    setHideCaught(false);
    setLimit(compact ? 6 : 30);
  };
  const clearFishFilters = () => resetFishFilters(false);
  const showCatalog = () => {
    resetFishFilters(true);
    setView('all');
  };
  const hasFilters = Boolean(
    query || kind !== 'all' || (view !== 'windows' && method !== 'all') || hideCaught || targetId !== null,
  );
  const kindName =
    ({ rare: '鱼王 / 鱼皇', special: '任务 / 特殊条目' } as Record<string, string>)[kind] ??
    kindLabel[kind as keyof typeof kindLabel];
  const ready = catalog !== null && forecasts !== null;

  return {
    embedded,
    openDetail,
    region,
    et,
    homeView,
    setHomeView,
    catalog,
    forecasts,
    visible,
    following,
    hideCaught,
    kindName,
    homeFiltersOpen,
    homeFilterId,
    setHomeFiltersOpen,
    data,
    progressReady,
    setHideCaught,
    kind,
    setKind,
    error,
    onReload,
    ready,
    windowHours,
    homePreview,
    forecastsById,
    now,
    progressError,
    compact,
    onOpenDetail,
    feedback,
    undoNotice,
    targetId,
    initialFilters,
    clearFishFilters,
    setView,
    reminderFish,
    flags,
    write,
    setReminderFish,
    onNotificationSettings,
    view,
    changeFilter,
    setTargetId,
    setMethod,
    onRegion,
    windowPhase,
    setWindowPhase,
    setWindowHours,
    showCatalog,
    searchField,
    setSearchField,
    text,
    setText,
    method,
    hasFilters,
    query,
    pending,
    busy,
    setProgressError,
    canEdit,
    fields,
    onConnect,
    displayed,
    selectedPhase,
    hours,
    expanded,
    limit,
    setLimit,
    onImport,
  };
}

type FishingViewContext = ReturnType<typeof useFishingBoardSessionState> & {
  fish: CatalogFish;
  forecast: FishForecast | undefined;
  state: ReturnType<typeof windowState>;
  field: FishProgressField;
  intent: NonNullable<ReturnType<typeof useFishingBoardSessionState>['pending']>;
  offerUndo: RefObject<boolean>;
};

function fishMethodLabel({ fish }: Readonly<Pick<FishingViewContext, 'fish'>>) {
  if (fish.method === 'spear') return '刺鱼';
  if (fish.method === 'ocean') return '海钓';
  return kindLabel[fish.kind];
}

function fishHomeFilterDescription({
  following,
  hideCaught,
  kindName,
}: Readonly<Pick<FishingViewContext, 'following' | 'hideCaught' | 'kindName'>>) {
  if (following) return '收藏或提醒 · 含已钓获';
  return `${hideCaught ? '未钓获' : '不限钓获状态'} · ${kindName}`;
}

function fishProgressFeedback({
  field,
  intent,
  offerUndo,
  fish,
}: Readonly<Pick<FishingViewContext, 'field' | 'intent' | 'offerUndo' | 'fish'>>) {
  if (field === 'alarm') {
    return intent.value ? '已保存这条鱼的提醒标记' : '已取消这条鱼的提醒';
  }
  if (field === 'caught' && !offerUndo.current) return '已撤销本次钓获修改';
  return `已${intent.value ? '标记' : '取消'}${field === 'caught' ? '钓获' : '收藏'}：${fish.name}`;
}

function fishWindowEmptyDescription({
  windowPhase,
  windowHours,
}: Readonly<Pick<FishingViewContext, 'windowPhase' | 'windowHours'>>) {
  if (windowPhase === 'open') return '此刻没有符合条件的限时窗口，可查看即将开放的鱼。';
  if (windowPhase === 'upcoming') {
    return `未来 ${windowHours} 小时内没有符合条件的窗口，可扩大时间范围。`;
  }
  return '当前目录暂无符合条件的不限时间天气记录。';
}

function fishEmptyDescription({
  hasFilters,
  view,
  windowPhase,
  windowHours,
}: Readonly<Pick<FishingViewContext, 'hasFilters' | 'view' | 'windowPhase' | 'windowHours'>>) {
  if (hasFilters) return '当前筛选下没有结果，并不代表目录未收录。';
  if (view === 'pinned') return '还没有收藏的鱼。可以在鱼类旁标记收藏。';
  if (view === 'followed') return '还没有关注的鱼。收藏或设置提醒后即可在这里查看。';
  if (view === 'windows') return fishWindowEmptyDescription({ windowPhase, windowHours });
  return '当前目录没有匹配记录。';
}

function FishSourceReference({ fish }: Readonly<Pick<FishingViewContext, 'fish'>>) {
  if (fish.spotId > 0 && (!fish.crossSourceAudit || fish.crossSourceAudit.sources.includes('fishcake'))) {
    return (
      <a
        href={`https://fish.ffmomola.com/ng/#/wiki/${fish.method === 'spear' ? 'spearfishing' : 'fishing'}/spot/${fish.spotId}/fish/${fish.id}`}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
      >
        <span>在鱼糕查看钓法参考</span>
        <ArrowUpRight className="size-3" aria-hidden="true" />
      </a>
    );
  }
  if (fish.crossSourceAudit?.sources.includes('teamcraft')) {
    return (
      <a
        href={`https://ffxivteamcraft.com/db/en/item/${fish.id}`}
        target="_blank"
        rel="noreferrer noopener"
        className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
      >
        <span>在 Teamcraft 查看获取资料</span>
        <ArrowUpRight className="size-3" aria-hidden="true" />
      </a>
    );
  }
  return null;
}

function FishCatalogRow({
  fish,
  targetId,
  state,
  forecasts,
  hours,
  now,
  forecast,
  flags,
  canEdit,
  progressReady,
  busy,
  progressError,
  pending,
  write,
  setReminderFish,
}: Readonly<
  Pick<
    FishingViewContext,
    | 'fish'
    | 'targetId'
    | 'state'
    | 'forecasts'
    | 'hours'
    | 'now'
    | 'forecast'
    | 'flags'
    | 'canEdit'
    | 'progressReady'
    | 'busy'
    | 'progressError'
    | 'pending'
    | 'write'
    | 'setReminderFish'
  >
>) {
  const isOpen = Boolean(state.open);

  return (
    <article
      className={cn(
        'fish-board__row flex flex-col gap-2.5 border-b border-border/80 py-3 transition-colors md:grid md:grid-cols-[minmax(0,1fr)_auto] md:items-start md:gap-4',
        isOpen && '-mx-2 rounded-r-xl border-l-2 border-l-[var(--fish-open-fg)] bg-[var(--fish-open-bg)]/18 px-3',
      )}
      key={fish.id}
    >
      <details {...(targetId === fish.id ? { open: true } : {})} className="min-w-0">
        <summary className="fish-board__row-main grid cursor-pointer list-none grid-cols-1 gap-2 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(140px,0.9fr)] md:items-center md:gap-3">
          <span className="min-w-0">
            <strong className="block text-sm font-semibold text-foreground">{fish.name}</strong>
            <small className="block text-xs text-muted-foreground">
              {fish.acquisitionContext?.label ?? fishMethodLabel({ fish })} · {fish.location}
            </small>
          </span>

          <span className="text-xs text-muted-foreground">
            {fish.bait.join(' → ') || '鱼饵资料待补'}
          </span>

          <span
            className={cn(
              'fish-board__window text-left md:text-right',
              isOpen && 'is-open',
            )}
          >
            <strong
              className={cn(
                isOpen
                  ? 'inline-flex items-center gap-1.5 rounded-full bg-[var(--fish-open-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fish-open-fg)]'
                  : 'block text-xs font-semibold text-foreground',
              )}
            >
              {isOpen && (
                <span className="size-1.5 rounded-full bg-[var(--fish-open-fg)]" aria-hidden="true" />
              )}
              {fishWindowStatus(fish, state, forecasts !== null, hours)}
            </strong>
            <small className="block text-[11px] text-muted-foreground tabular-nums">
              {windowCountdown(state, now)}
            </small>
            <WindowPeriod window={state.open ?? state.next} />
          </span>
        </summary>

        <div className="mt-3 space-y-2 rounded-lg border border-border/80 bg-muted/40 p-3.5 text-xs leading-relaxed text-foreground/90">
          <p className="font-medium text-foreground">
            {fish.zone} · {fish.location}
            {fish.patch ? ` · ${fish.patch} 版本` : ''}
          </p>
          {fish.acquisitionContext?.locations.length ? (
            <p>
              来源记录地点：{fish.acquisitionContext.locations.map((s) => s.name).join('、')}。
              {evidenceDescription(fish)}
            </p>
          ) : null}
          <p>
            鱼饵路径：{fish.bait.join(' → ') || '尚未收录'}
            {fish.tug ? ` · ${tugLabel[fish.tug] ?? fish.tug}` : ''}
            {fish.hookset ? ` · ${hookLabel[fish.hookset] ?? fish.hookset}` : ''}
          </p>
          {fish.conditions.length ? (
            <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
              {fish.conditions.map((condition) => (
                <li key={condition}>{condition}</li>
              ))}
            </ul>
          ) : null}
          {fish.intuitionCrosscheck ? (
            <p className="text-muted-foreground">
              鱼识来源核对：
              {fish.intuitionCrosscheck.description ||
                (fish.intuitionCrosscheck.status === 'matched'
                  ? '鱼糕与 Tracker 的前置鱼、数量、时长及时间天气条件一致。'
                  : '来源资料尚不完整。')}
              <small>
                {' '}
                核对于 {new Date(fish.intuitionCrosscheck.checkedAt).toLocaleDateString('zh-CN')}。
              </small>
            </p>
          ) : null}
          {fish.crossSourceAudit ? (
            <div className="rounded border border-border/70 bg-card/80 p-2.5 text-muted-foreground">
              <p className="font-medium text-foreground">
                资料交叉核对：
                {fish.crossSourceAudit.specialContent
                  ? '图鉴外专项获取记录'
                  : auditStatus[fish.crossSourceAudit.status]}{' '}
                · {fish.crossSourceAudit.compared} 项可比资料。
              </p>
              {fish.crossSourceAudit.notes.map((note) => (
                <p key={note}>{note}</p>
              ))}
            </div>
          ) : null}
          {fish.rule ? (
            <p className="text-muted-foreground">
              ET {etTime(fish.rule.startHour)} – {etTime(fish.rule.endHour)} · 天气：
              {fish.rule.previousWeather.join(' / ') || '不限'} →{' '}
              {fish.rule.currentWeather.join(' / ') || '不限'}
              。时间规则来自社区数据；鱼饵、鱼识及技能条件仍需另行满足。
            </p>
          ) : (
            <p className="text-muted-foreground">{fishFallbackAdvice(fish, state)}</p>
          )}
          {forecast?.windows.some((window) => !window.unrestricted) ? (
            <ol className="space-y-1 border-t border-border/70 pt-2 text-[11px] tabular-nums">
              {forecast.windows
                .filter((window) => !window.unrestricted)
                .slice(0, 5)
                .map((window) => (
                  <li key={window.occurrenceKey} className="flex flex-wrap justify-between gap-2">
                    <span>
                      {localTime(window.startsAtUtcMs)} — {localTime(window.endsAtUtcMs)}
                    </span>
                    <span className="text-muted-foreground">
                      {window.weatherSegments && window.weatherSegments.length > 1
                        ? '连续窗口，包含多段天气'
                        : `${window.weatherChain.previous} → ${window.weatherChain.current}`}
                    </span>
                  </li>
                ))}
            </ol>
          ) : null}
          <FishSourceReference fish={fish} />
        </div>
      </details>

      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
        {(['pinned', 'caught'] as const).map((field) => {
          const active = flags.get(`${fish.id}:${field}`)?.value ?? false;
          return (
            <button
              type="button"
              key={field}
              aria-label={`${field === 'pinned' ? '收藏' : '钓获'} ${fish.name}`}
              aria-pressed={active}
              disabled={!canEdit || !progressReady || busy || progressError !== null || pending !== null}
              title={!canEdit ? '连接工作空间并启用钓鱼模块后保存标记' : undefined}
              onClick={() => {
                void write(fish, field);
              }}
              className={cn(
                'rounded-md border px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-45',
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:bg-secondary hover:text-primary',
              )}
            >
              {field === 'pinned' ? '收藏' : '钓获'}
            </button>
          );
        })}
        <button
          type="button"
          aria-label={`提醒 ${fish.name}`}
          aria-pressed={flags.get(`${fish.id}:alarm`)?.value ?? false}
          disabled={!canEdit || !progressReady || busy || pending !== null || progressError !== null}
          onClick={() => setReminderFish(fish)}
          className={cn(
            'rounded-md border px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-45',
            flags.get(`${fish.id}:alarm`)?.value
              ? 'border-primary bg-secondary text-primary'
              : 'border-border bg-card text-foreground hover:bg-secondary hover:text-primary',
          )}
        >
          提醒
        </button>
      </div>
    </article>
  );
}

function FishHomePreview({
  openDetail,
  region,
  et,
  homeView,
  setHomeView,
  catalog,
  forecasts,
  visible,
  following,
  hideCaught,
  kindName,
  homeFiltersOpen,
  homeFilterId,
  setHomeFiltersOpen,
  data,
  progressReady,
  setHideCaught,
  kind,
  setKind,
  error,
  onReload,
  ready,
  windowHours,
  homePreview,
  forecastsById,
  now,
  progressError,
}: Readonly<
  Pick<
    FishingViewContext,
    | 'openDetail'
    | 'region'
    | 'et'
    | 'homeView'
    | 'setHomeView'
    | 'catalog'
    | 'forecasts'
    | 'visible'
    | 'following'
    | 'hideCaught'
    | 'kindName'
    | 'homeFiltersOpen'
    | 'homeFilterId'
    | 'setHomeFiltersOpen'
    | 'data'
    | 'progressReady'
    | 'setHideCaught'
    | 'kind'
    | 'setKind'
    | 'error'
    | 'onReload'
    | 'ready'
    | 'windowHours'
    | 'homePreview'
    | 'forecastsById'
    | 'now'
    | 'progressError'
  >
>) {
  return (
    <Card
      role="region"
      className="fish-glance gap-3 py-4"
      aria-label="钓鱼鱼窗概览"
      data-testid="fishing-board"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-5 pb-0">
        <div className="flex items-center gap-2.5">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--mod-fish-bg)] text-[var(--mod-fish-fg)]"
            aria-hidden="true"
          >
            <Fish className="size-4" />
          </span>
          <h2 className="font-serif text-[21px] leading-tight font-bold text-foreground">钓鱼</h2>
          <span
            aria-label={`${region === 'cn' ? '国服' : '国际服'}艾欧泽亚时间`}
            className="rounded-full bg-[var(--mod-fish-bg)]/70 px-2.5 py-0.5 text-[11px] font-medium text-[var(--mod-fish-fg)] tabular-nums"
          >
            ET <strong className="font-semibold text-[var(--mod-fish-fg)]">{String(et.hour).padStart(2, '0')}:{String(et.minute).padStart(2, '0')}</strong>
          </span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => openDetail()}
          className="text-primary"
        >
          <span>全部鱼窗</span>
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </Button>
      </CardHeader>

      <CardContent className="space-y-3 px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <fieldset
            className="inline-flex rounded-xl border border-border/80 bg-muted/75 p-0.5"
            aria-label="首页鱼窗切换"
          >
            {(
              [
                ['open', '开放中鱼窗'],
                ['upcoming', '未来鱼窗'],
                ['followed', '关注鱼窗'],
              ] as const
            ).map(([value, label]) => (
              <button
                type="button"
                key={value}
                aria-pressed={homeView === value}
                onClick={() => setHomeView(value)}
                className={cn(
                  'rounded-lg px-2.5 py-1 text-xs font-medium transition',
                  homeView === value
                    ? 'bg-card font-semibold text-primary shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </fieldset>

          <button
            type="button"
            aria-expanded={homeFiltersOpen}
            aria-controls={homeFilterId}
            onClick={() => setHomeFiltersOpen((value) => !value)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-muted-foreground transition hover:bg-secondary hover:text-primary"
          >
            <UiIcon name="sliders" className="size-3.5" />
            <span>筛选</span>
          </button>
        </div>

        <p className="text-[11px] text-muted-foreground">
          {catalog && forecasts ? `${visible.length} 条 · ` : ''}
          {fishHomeFilterDescription({ following, hideCaught, kindName })}
        </p>

        <div
          id={homeFilterId}
          hidden={!homeFiltersOpen}
          className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-muted/50 p-3 text-xs"
          aria-label="当前鱼窗筛选"
        >
          {following ? (
            <span className="text-muted-foreground">收藏或提醒 · 含已钓获</span>
          ) : (
            <>
              {data.readProgress ? (
                <label className="flex items-center gap-1.5 text-foreground">
                  <input
                    type="checkbox"
                    checked={hideCaught}
                    disabled={!progressReady}
                    onChange={(event) => setHideCaught(event.target.checked)}
                    className="accent-[var(--primary)]"
                  />
                  <span>只看未钓获</span>
                </label>
              ) : null}
              <label className="flex items-center gap-1.5 text-muted-foreground">
                <span>鱼种</span>
                <NativeSelect
                  size="sm"
                  aria-label="首页鱼种"
                  value={kind}
                  onChange={(event) => setKind(event.target.value)}
                >
                  <option value="rare">鱼王 / 鱼皇</option>
                  <option value="all">全部鱼种</option>
                </NativeSelect>
              </label>
            </>
          )}
          <div className="ml-auto flex items-center gap-2">
            <Button
              type="button"
              variant="link"
              size="xs"
              className="h-auto p-0"
              onClick={() => openDetail({ view: 'all', kind: 'all', hideCaught: false, text: '' })}
            >
              查看全部鱼类
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setHomeFiltersOpen(false)}
            >
              完成筛选
            </Button>
          </div>
        </div>

        {error && (
          <p
            className="rounded-md bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
            role="alert"
          >
            {error}{' '}
            <button type="button" onClick={onReload} className="font-semibold underline">
              重试
            </button>
          </p>
        )}

        {!error && !ready && (
          <output className="block py-4 text-xs text-muted-foreground">正在计算鱼窗…</output>
        )}

        {!error && ready && visible.length === 0 && (
          <div className="rounded-lg border border-dashed border-border p-4 text-xs">
            <strong className="block font-semibold text-foreground">
              {homeView === 'followed' ? '还没有关注的鱼' : '当前暂无符合条件的鱼窗'}
            </strong>
            <p className="mt-1 text-muted-foreground">{homeEmptyDescription(homeView, windowHours)}</p>
            <Button
              type="button"
              variant="link"
              size="xs"
              className="mt-1.5 h-auto p-0 text-primary"
              onClick={() =>
                homeView === 'upcoming' ? setHomeFiltersOpen(true) : setHomeView('upcoming')
              }
            >
              {homeView === 'upcoming' ? '调整筛选' : '查看未来鱼窗 →'}
            </Button>
          </div>
        )}

        {!error && ready && visible.length > 0 && (
          <>
            <ul
              key={homeView}
              className="fish-glance__list divide-y divide-border/80 group-data-[wide=true]/slot:grid group-data-[wide=true]/slot:grid-cols-2 group-data-[wide=true]/slot:gap-x-6"
              aria-label="鱼窗列表"
            >
              {homePreview.map((fish) => {
                const state = windowState(fish, forecastsById.get(fish.id), now);
                const displayedWindow =
                  homeView === 'upcoming' ? state.next : (state.open ?? state.next);
                const isOpen = Boolean(state.open);
                return (
                  <li key={fish.id}>
                    <button
                      type="button"
                      onClick={() =>
                        openDetail({
                          view: 'all',
                          kind: 'all',
                          method: 'all',
                          hideCaught: false,
                          text: '',
                          fishId: fish.id,
                        })
                      }
                      aria-label={`查看${fish.name}的完整鱼窗`}
                      className="-mx-1.5 flex w-[calc(100%+0.75rem)] items-start justify-between gap-3 rounded-lg px-1.5 py-2.5 text-left transition hover:bg-secondary/40"
                    >
                      <span className="min-w-0">
                        <strong className="flex items-center gap-1.5 truncate text-sm font-semibold text-foreground">
                          {isOpen && (
                            <span
                              className="size-2 shrink-0 rounded-full bg-[var(--fish-open-fg)] animate-pulse"
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">{fish.name}</span>
                        </strong>
                        <small className="block truncate text-[11px] text-muted-foreground">
                          {fish.location}
                        </small>
                      </span>
                      <span className="fish-glance__time shrink-0 text-right">
                        <small className="block text-xs font-medium text-primary tabular-nums">
                          {homeWindowCountdown(homeView, state, displayedWindow, now)}
                        </small>
                        <WindowPeriod window={displayedWindow} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>

            {visible.length > homePreview.length && (
              <button
                type="button"
                onClick={() => openDetail()}
                className="flex w-full items-center justify-between rounded-lg bg-muted/60 px-3 py-2 text-xs transition hover:bg-secondary"
              >
                <span className="text-muted-foreground">
                  展示前 {homePreview.length} 条，另有 {visible.length - homePreview.length} 条
                </span>
                <strong className="font-semibold text-primary">
                  查看全部鱼窗 <span aria-hidden="true">↗</span>
                </strong>
              </button>
            )}
          </>
        )}

        {catalog && gameDataSource() !== 'live' ? (
          <output className="fish-glance__message block text-[11px] text-muted-foreground">
            {gameDataSource() === 'cached'
              ? '当前使用已保存的站点修订缓存，可能不是最新版本。'
              : '当前使用内置鱼类目录，站点最新人工修订尚未获取。'}
          </output>
        ) : null}

        {progressError ? (
          <p className="fish-glance__message text-xs text-[var(--status-danger-fg)]" role="alert">
            {progressError}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function FishFullBoard(context: FishingViewContext) {
  const {
    compact,
    embedded,
    et,
    onOpenDetail,
    openDetail,
    catalog,
    feedback,
    undoNotice,
    targetId,
    initialFilters,
    forecasts,
    now,
    clearFishFilters,
    setView,
    reminderFish,
    region,
    flags,
    write,
    setReminderFish,
    onNotificationSettings,
    view,
    changeFilter,
    setTargetId,
    setKind,
    setMethod,
    setHideCaught,
    onRegion,
    windowPhase,
    setWindowPhase,
    windowHours,
    setWindowHours,
    showCatalog,
    searchField,
    setSearchField,
    text,
    setText,
    kind,
    method,
    hasFilters,
    query,
    kindName,
    hideCaught,
    error,
    onReload,
    progressError,
    pending,
    busy,
    setProgressError,
    visible,
    canEdit,
    progressReady,
    fields,
    onConnect,
    displayed,
    forecastsById,
    selectedPhase,
    hours,
    expanded,
    limit,
    setLimit,
    onImport,
  } = context;

  return (
    <section
      className="fish-board space-y-4"
      aria-label="钓鱼时钟"
      data-testid="fishing-board"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--mod-fish-bg)] text-[var(--mod-fish-fg)]"
            aria-hidden="true"
          >
            <Fish className="size-4" />
          </span>
          <h2 className="font-serif text-xl font-bold text-foreground">钓鱼</h2>
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="rounded-full bg-[var(--mod-fish-bg)]/70 px-2.5 py-1 text-[var(--mod-fish-fg)] tabular-nums">
            艾欧泽亚时间{' '}
            <strong className="font-semibold text-[var(--mod-fish-fg)]">
              {String(et.hour).padStart(2, '0')}:{String(et.minute).padStart(2, '0')}
            </strong>
          </span>
          {embedded && onOpenDetail ? (
            <Button type="button" variant="ghost" size="xs" onClick={() => openDetail()}>
              查看完整鱼窗 ↗
            </Button>
          ) : null}
        </div>
      </header>

      {catalog && gameDataSource() !== 'live' ? (
        <output className="block rounded-lg bg-[var(--status-warn-bg)] px-3 py-1.5 text-xs text-[var(--status-warn-fg)]">
          {gameDataSource() === 'cached'
            ? '当前使用上次保存的站点修订缓存。'
            : '当前使用内置鱼类目录；站点人工修订尚未更新。'}
        </output>
      ) : null}

      {feedback ? undoNotice : null}

      {targetId !== null &&
      initialFilters?.windowStartsAt !== undefined &&
      forecasts !== null &&
      initialFilters.windowStartsAt < now &&
      !forecasts.some(
        (f) =>
          f.id === initialFilters.fishId &&
          f.windows.some((w) => w.startsAtUtcMs === initialFilters.windowStartsAt),
      ) ? (
        <output className="block rounded-lg bg-secondary/70 px-3 py-1.5 text-xs text-foreground">
          原提醒的窗口已结束或已更新，下面显示最新鱼窗。
        </output>
      ) : null}

      {targetId !== null ? (
        <p className="text-xs text-muted-foreground">
          已定位所选鱼类。{' '}
          <button
            type="button"
            onClick={() => {
              clearFishFilters();
              setView('all');
            }}
            className="font-medium text-primary underline"
          >
            查看全部鱼类
          </button>
        </p>
      ) : null}

      {targetId !== null && catalog && !catalog.fish.some((f) => f.id === targetId) ? (
        <p
          role="alert"
          className="rounded-lg bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn-fg)]"
        >
          当前区服目录尚未收录这条鱼，可查看全部鱼类或切换区服。
        </p>
      ) : null}

      {reminderFish ? (
        <FishReminderPanel
          key={region + ':' + reminderFish.id}
          fish={reminderFish}
          region={region}
          enabled={flags.get(`${reminderFish.id}:alarm`)?.value ?? false}
          caught={flags.get(`${reminderFish.id}:caught`)?.value ?? false}
          onSave={(value) =>
            write(reminderFish, 'alarm', {
              value,
              expectedRevision: flags.get(`${reminderFish.id}:alarm`)?.revision ?? 0,
            })
          }
          onClose={() => setReminderFish(null)}
          {...(onNotificationSettings ? { onSettings: onNotificationSettings } : {})}
        />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset
          className="inline-flex rounded-lg border border-border bg-muted p-0.5"
          aria-label="钓鱼视图"
        >
          {(
            [
              ['windows', '鱼窗查询'],
              ['all', '全部资料'],
              ['followed', '我的关注'],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={view === value}
              onClick={() =>
                changeFilter(() => {
                  setTargetId(null);
                  setView(value);
                  setKind('all');
                  setMethod('all');
                  setHideCaught(false);
                })
              }
              className={cn(
                'rounded-md px-3 py-1.5 text-xs font-medium transition',
                view === value
                  ? 'bg-card font-semibold text-primary shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </fieldset>

        <label className="flex items-center gap-2 text-xs">
          <span className="visually-hidden">钓鱼区服</span>
          <NativeSelect
            size="sm"
            aria-label="钓鱼区服"
            value={region}
            onChange={(event) => onRegion(event.target.value as FishRegion)}
          >
            <option value="cn">国服</option>
            <option value="global">国际服</option>
          </NativeSelect>
        </label>
      </div>

      {view === 'windows' ? (
        <fieldset className="flex flex-wrap gap-1.5" aria-label="鱼窗状态">
          {(
            [
              ['open', '开放中'],
              ['upcoming', '即将开放'],
              ['always', '时间天气不限'],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={windowPhase === value}
              onClick={() => changeFilter(() => setWindowPhase(value))}
              className={cn(
                'rounded-full border px-3 py-1 text-xs transition',
                windowPhase === value
                  ? 'border-primary bg-primary font-semibold text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:bg-secondary hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </fieldset>
      ) : null}

      {view === 'windows' && windowPhase === 'upcoming' ? (
        <fieldset className="flex flex-wrap items-center gap-1.5" aria-label="鱼窗时间范围">
          <span className="mr-1 text-xs text-muted-foreground">从现在起</span>
          {(
            [
              [6, '6 小时'],
              [24, '24 小时'],
              [72, '3 天'],
              [168, '7 天'],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={windowHours === value}
              onClick={() => setWindowHours(value)}
              className={cn(
                'rounded-md border px-2.5 py-1 text-xs transition',
                windowHours === value
                  ? 'border-primary bg-secondary font-semibold text-primary'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </fieldset>
      ) : null}

      <p className="text-xs text-muted-foreground">
        {fishScopeDescription(view, windowPhase, windowHours)}
        {view === 'windows' ? (
          <button
            type="button"
            onClick={showCatalog}
            className="ml-1.5 font-medium text-primary hover:underline"
          >
            海钓、刺鱼或找不到鱼？查看全部资料
          </button>
        ) : null}
      </p>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-muted/40 p-3 md:grid-cols-[minmax(0,1.5fr)_auto_auto]">
        <label className="grid gap-1 text-xs text-muted-foreground">
          <span>搜索</span>
          <span className="flex items-center gap-1.5">
            <NativeSelect
              size="sm"
              aria-label="搜索范围"
              value={searchField}
              onChange={(event) =>
                changeFilter(() => setSearchField(event.target.value as SearchField))
              }
            >
              <option value="name">鱼名</option>
              <option value="location">钓场 / 地区</option>
              <option value="bait">鱼饵</option>
              <option value="all">全部字段</option>
            </NativeSelect>
            <Input
              aria-label="搜索鱼类"
              type="search"
              value={text}
              placeholder={fishSearchPlaceholder(searchField)}
              onChange={(event) =>
                changeFilter(() => {
                  setText(event.target.value);
                  setTargetId(null);
                })
              }
              className="h-8 flex-1 text-xs"
            />
          </span>
        </label>

        <label className="grid gap-1 text-xs text-muted-foreground">
          <span>鱼种</span>
          <NativeSelect
            size="sm"
            aria-label="鱼类类型"
            value={kind}
            onChange={(event) => changeFilter(() => setKind(event.target.value))}
          >
            <option value="all">全部鱼种</option>
            <option value="rare">鱼王与鱼皇</option>
            <option value="big">鱼王</option>
            <option value="legendary">鱼皇</option>
            <option value="normal">普通鱼</option>
            {view !== 'windows' ? <option value="special">任务 / 特殊条目</option> : null}
          </NativeSelect>
        </label>

        {view !== 'windows' ? (
          <label className="grid gap-1 text-xs text-muted-foreground">
            <span>获取方式</span>
            <NativeSelect
              size="sm"
              aria-label="获取方式"
              value={method}
              onChange={(event) => changeFilter(() => setMethod(event.target.value as Method))}
            >
              <option value="all">全部方式</option>
              <option value="rod">竿钓</option>
              <option value="spear">刺鱼</option>
              <option value="ocean">海钓</option>
            </NativeSelect>
          </label>
        ) : null}
      </div>

      {hasFilters ? (
        <div className="flex flex-wrap items-center gap-2 text-xs" aria-label="已应用筛选">
          <span className="text-muted-foreground">当前筛选</span>
          {query ? (
            <button
              type="button"
              aria-label="清除搜索词"
              onClick={() => changeFilter(() => setText(''))}
              className="rounded-full border border-border bg-secondary/70 px-2.5 py-0.5 text-primary"
            >
              搜索：{text} ×
            </button>
          ) : null}
          {kind !== 'all' ? (
            <button
              type="button"
              aria-label="清除鱼种筛选"
              onClick={() => changeFilter(() => setKind('all'))}
              className="rounded-full border border-border bg-secondary/70 px-2.5 py-0.5 text-primary"
            >
              {kindName} ×
            </button>
          ) : null}
          {method !== 'all' && view !== 'windows' ? (
            <button
              type="button"
              aria-label="清除获取方式筛选"
              onClick={() => changeFilter(() => setMethod('all'))}
              className="rounded-full border border-border bg-secondary/70 px-2.5 py-0.5 text-primary"
            >
              {{ rod: '竿钓', spear: '刺鱼', ocean: '海钓' }[method]} ×
            </button>
          ) : null}
          {hideCaught ? (
            <button
              type="button"
              onClick={() => changeFilter(() => setHideCaught(false))}
              className="rounded-full border border-border bg-secondary/70 px-2.5 py-0.5 text-primary"
            >
              只看未钓获 ×
            </button>
          ) : null}
          <button
            type="button"
            onClick={clearFishFilters}
            className="text-primary underline underline-offset-2"
          >
            清除筛选
          </button>
        </div>
      ) : null}

      {query && view !== 'all' ? (
        <Button type="button" variant="outline" size="xs" onClick={showCatalog}>
          在全部资料中搜索“{text}”
        </Button>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
        >
          {error}{' '}
          <button type="button" onClick={onReload} className="font-semibold underline">
            重试
          </button>
        </p>
      ) : null}

      {progressError ? (
        <p
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
        >
          <span>{progressError}</span>
          {pending ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={busy}
              onClick={() => {
                const fish = catalog?.fish.find((f) => f.id === pending.fishId);
                if (fish) {
                  setProgressError(null);
                  void write(fish, pending.field);
                }
              }}
            >
              重试保存
            </Button>
          ) : null}
          <Button type="button" variant="ghost" size="xs" onClick={onReload}>
            重新读取
          </Button>
        </p>
      ) : null}

      {!catalog ? (
        <output className="block py-6 text-sm text-muted-foreground">正在读取鱼类目录…</output>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <output className="font-medium text-foreground tabular-nums">
              {fishBoardSummary(forecasts !== null, view, windowPhase, windowHours, visible.length)}
            </output>
            {canEdit ? (
              <label className="flex items-center gap-1.5 text-muted-foreground">
                <input
                  type="checkbox"
                  checked={hideCaught}
                  disabled={!progressReady}
                  onChange={(event) => changeFilter(() => setHideCaught(event.target.checked))}
                  className="accent-[var(--primary)]"
                />
                <span>
                  隐藏已钓获 · 已记录 {fields.filter((field) => field.field === 'caught' && field.value).length}{' '}
                  种
                </span>
              </label>
            ) : (
              <p className="text-muted-foreground">
                无需登录即可查鱼窗。
                {onConnect ? (
                  <button
                    type="button"
                    onClick={onConnect}
                    className="ml-1 font-medium text-primary underline"
                  >
                    连接工作空间保存钓获与收藏
                  </button>
                ) : (
                  '连接工作空间并启用钓鱼模块后可保存标记。'
                )}
              </p>
            )}
          </div>

          <div
            className="hidden grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(140px,0.9fr)_140px] gap-3 border-b border-border pb-2 text-xs font-medium text-muted-foreground md:grid"
            aria-hidden="true"
          >
            <span>鱼类 / 钓场</span>
            <span>推荐鱼饵</span>
            <span className="text-right">鱼窗</span>
            <span className="text-right">标记</span>
          </div>

          <div className="fish-board__list">
            {displayed.map((fish) => {
              const forecast = forecastsById.get(fish.id);
              const rawState = windowState(fish, forecast, now);
              const state = selectedPhase === 'upcoming' ? { ...rawState, open: null } : rawState;
              return (
                <FishCatalogRow
                  key={fish.id}
                  fish={fish}
                  targetId={targetId}
                  state={state}
                  forecasts={forecasts}
                  hours={hours}
                  now={now}
                  forecast={forecast}
                  flags={flags}
                  canEdit={canEdit}
                  progressReady={progressReady}
                  busy={busy}
                  progressError={progressError}
                  pending={pending}
                  write={write}
                  setReminderFish={setReminderFish}
                />
              );
            })}
          </div>

          {visible.length === 0 && forecasts !== null ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/40 p-6 text-center text-xs">
              <p className="text-muted-foreground">
                {fishEmptyDescription({ hasFilters, view, windowPhase, windowHours })}
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {hasFilters ? (
                  <Button type="button" variant="outline" size="xs" onClick={clearFishFilters}>
                    清除筛选
                  </Button>
                ) : null}
                {view === 'windows' && windowPhase === 'open' ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setWindowPhase('upcoming')}
                  >
                    查看即将开放
                  </Button>
                ) : null}
                {view !== 'all' ? (
                  <Button type="button" variant="outline" size="xs" onClick={showCatalog}>
                    {query ? '保留搜索词，查全部资料' : '查看全部资料'}
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            {!embedded && !expanded && visible.length > limit ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLimit((n) => n + (compact ? 10 : 30))}
              >
                显示更多（还有 {visible.length - limit} 种）
              </Button>
            ) : null}
            {onImport ? (
              <Button type="button" variant="outline" size="sm" onClick={onImport}>
                导入鱼糕钓获记录
              </Button>
            ) : null}
          </div>

          <details className="rounded-xl border border-border bg-muted/35 p-3.5 text-xs text-muted-foreground">
            <summary className="cursor-pointer font-semibold text-foreground select-none">
              数据覆盖与来源
            </summary>
            <div className="mt-2 space-y-1.5 leading-relaxed">
              <p>
                {region === 'cn' ? '国服' : '国际服'}目录 {catalog.coverage.total} 条 · 有窗口规则{' '}
                {catalog.coverage.forecast} 条 · 无时间天气限制 {catalog.coverage.always} 条 ·
                普通鱼窗未收录或其他玩法 {catalog.coverage.unknown} 条。完整目录参与筛选，页面显示数量不会限制鱼窗计算。
              </p>
              {catalog.accuracy ? (
                <p>
                  已对照国服游戏表核对 {catalog.accuracy.weatherMatched} 条规则的天气概率；
                  {catalog.accuracy.fishWithPredators} 条含前置鱼条件。鱼识条件以鱼糕及其他来源交叉核对为准；资料有冲突或缺失时会保留提示。
                </p>
              ) : null}
              {catalog.intuitionCrosscheck && !catalog.crossSourceAudit ? (
                <p>
                  鱼识跨源比对 {catalog.intuitionCrosscheck.total} 条：
                  {catalog.intuitionCrosscheck.matched} 条一致、
                  {catalog.intuitionCrosscheck.supplemented ?? 0} 条已按鱼糕补全时长、
                  {catalog.intuitionCrosscheck.partial} 条资料待补、
                  {catalog.intuitionCrosscheck.conflicts} 条条件差异，详情保留来源与具体说明。
                </p>
              ) : null}
              {catalog.crossSourceAudit ? (
                <div className="space-y-1">
                  <p>
                    全目录交叉核对 {catalog.crossSourceAudit.total} 条：
                    {catalog.crossSourceAudit.checked} 条图鉴鱼可比资料已核对、
                    {catalog.crossSourceAudit.special ?? 0} 条任务或特殊记录、
                    {catalog.crossSourceAudit.partial} 条图鉴鱼条件来源不足、
                    {catalog.crossSourceAudit.conflicts} 条差异待处理。鱼识时长已收录{' '}
                    {catalog.crossSourceAudit.intuitionRecords ?? 0} 条。
                  </p>
                  {catalog.crossSourceAudit.special ? (
                    <p>
                      特殊记录中，已定位 {catalog.crossSourceAudit.specialWithLocations ?? 0}{' '}
                      条的获取地点，{catalog.crossSourceAudit.specialWithBaits ?? 0}{' '}
                      条收录来源鱼饵；{catalog.crossSourceAudit.specialSourceOnly ?? 0}{' '}
                      条仍缺少可核验的社区获取记录。任务触发条件与普通鱼窗分开展示。
                    </p>
                  ) : null}
                  <p>
                    核对日期{' '}
                    {new Date(catalog.crossSourceAudit.checkedAt).toLocaleDateString('zh-CN')}。
                    <a
                      href="https://github.com/jdysw/ff14-hub/blob/main/data/fishing-full-crosscheck.json"
                      target="_blank"
                      rel="noreferrer noopener"
                      className="ml-1 font-medium text-primary hover:underline"
                    >
                      查看逐条核对报告 ↗
                    </a>
                  </p>
                </div>
              ) : null}
              <p>
                目录更新于 {new Date(catalog.generatedAt).toLocaleDateString('zh-CN')}。国服名称与身份来自游戏表，时间天气规则来自社区；海钓和未知规则不套用普通鱼窗。
              </p>
              <p>
                <a
                  href={`https://github.com/icykoneko/ff14-fish-tracker-app/tree/${catalog.versions.tracker}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-primary hover:underline"
                >
                  Fish Tracker 规则来源
                </a>
                {' / '}
                <a
                  href={`https://github.com/thewakingsands/ffxiv-datamining-cn/tree/${catalog.versions.cn}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-primary hover:underline"
                >
                  国服游戏表
                </a>
              </p>
            </div>
          </details>
        </>
      )}
    </section>
  );
}

function FishingBoardSession(
  props: FishingBoardProps & {
    region: FishRegion;
    onRegion: (region: FishRegion) => void;
    onReload: () => void;
  },
) {
  const context = useFishingBoardSessionState(props) as FishingViewContext;
  if (context.embedded) return <FishHomePreview {...context} />;
  return <FishFullBoard {...context} />;
}

function fishMatchesKind(
  fish: CatalogFish,
  kind: string,
  embedded: boolean,
  following: boolean,
): boolean {
  if (embedded && following) return true;
  if (kind === 'all') return true;
  if (kind === 'special') return Boolean(fish.acquisitionContext);
  if (kind === 'rare') return !fish.acquisitionContext && fish.kind !== 'normal';
  return !fish.acquisitionContext && fish.kind === kind;
}

function fishSearchValues(fish: CatalogFish, field: SearchField): string[] {
  const names = [fish.name, fish.englishName, ...(fish.aliases ?? [])];
  const locations = [
    fish.zone,
    fish.location,
    ...(fish.acquisitionContext?.locations.map((s) => s.name) ?? []),
  ];
  if (field === 'name') return names;
  if (field === 'location') return locations;
  if (field === 'bait') return fish.bait;
  return [...names, ...locations, ...fish.bait, fish.acquisitionContext?.label ?? ''];
}

function fishMatchesWindow(
  fish: CatalogFish,
  state: ReturnType<typeof windowState>,
  options: Readonly<{
    following: boolean;
    view: View;
    selectedPhase: WindowPhase | null;
    windowHours: WindowHours;
    windowAsOf: number;
  }>,
): boolean {
  if (options.following || options.view !== 'windows') return true;
  if (fish.method !== 'rod') return false;
  if (options.selectedPhase === 'open') return state.open !== null;
  if (options.selectedPhase === 'upcoming') {
    return (
      state.next !== null &&
      state.next.startsAtUtcMs <= options.windowAsOf + options.windowHours * 3_600_000
    );
  }
  return state.always;
}
