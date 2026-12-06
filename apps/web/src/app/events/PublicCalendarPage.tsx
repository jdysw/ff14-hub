/** 独立公开活动中心：日历和列表双视图，匿名访问，和个人工作台数据完全隔离。 */
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Calendar as CalendarIcon, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import {
  eventCalendarResponseSchema,
  type EventCalendarItem,
  type EventCalendarResponse,
} from '@ff14-hub/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { readCachedPublicCalendar, saveCachedPublicCalendar } from '../local/public-calendar-cache';
import {
  calendarEndCondition,
  calendarOverview,
  calendarTimeLabel,
  chinaDateTime,
  chinaMonthDays,
  chinaToday,
  displayCalendarTitle,
  eventStatus,
  eventsForChinaDay,
  hasKnownStart,
  type CalendarPhase,
} from './public-calendar-utils';

type DataState =
  | { readonly status: 'loading' }
  | { readonly status: 'failed' }
  | { readonly status: 'loaded'; readonly data: EventCalendarResponse; readonly offset: number };

type DisplayMode = 'month' | 'list';
type PhaseFilter = 'all' | 'active' | 'upcoming' | 'ending' | 'unscheduled' | 'history';
const PHASES: ReadonlyArray<{ value: PhaseFilter; label: string }> = [
  { value: 'all', label: '未结束' },
  { value: 'active', label: '进行中' },
  { value: 'upcoming', label: '即将开始' },
  { value: 'ending', label: '即将结束' },
  { value: 'unscheduled', label: '时间待确认' },
  { value: 'history', label: '历史已结束' },
];
const ICAL_URL = '/api/v1/events/calendar.ics';

const PHASE_LABELS: Record<CalendarPhase, string> = {
  active: '进行中',
  upcoming: '即将开始',
  ending: '即将结束',
  ended: '已结束',
  unscheduled: '时间待确认',
};

function eventPhaseBadge(status: CalendarPhase): string {
  if (status === 'ending') return 'bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]';
  if (status === 'upcoming') return 'bg-[var(--fish-soon-bg)] text-[var(--fish-soon-fg)]';
  if (status === 'active') return 'bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]';
  return 'bg-muted text-muted-foreground';
}

function CalendarEvent({
  event,
  now,
  onSelect,
}: {
  readonly event: EventCalendarItem;
  readonly now: number;
  readonly onSelect: (event: EventCalendarItem) => void;
}) {
  const status = eventStatus(event, now);
  const label =
    status === 'active' && event.endsAt === null
      ? '已开始 · 结束待确认'
      : PHASE_LABELS[status];

  return (
    <li className="rounded-xl border border-border/80 bg-card/90 shadow-2xs transition hover:border-primary/45 hover:bg-secondary/35">
      <button
        type="button"
        onClick={() => onSelect(event)}
        className="flex w-full items-start justify-between gap-3 p-3.5 text-left"
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <Badge variant="secondary" className="text-[11px] font-semibold text-primary">
              {event.category || '官方公告'}
            </Badge>
            <span
              className={cn(
                'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
                eventPhaseBadge(status),
              )}
            >
              {label}
            </span>
          </div>
          <strong className="block text-sm leading-snug font-semibold text-foreground">
            {displayCalendarTitle(event.title)}
          </strong>
          <span className="block text-xs text-muted-foreground tabular-nums">
            {calendarTimeLabel(event)}
          </span>
          {event.description && (
            <span className="line-clamp-2 block text-xs text-muted-foreground/90">
              {event.description}
            </span>
          )}
        </div>
        {event.sourceUrl && (
          <ArrowUpRight className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
      </button>
    </li>
  );
}

function EventDetailSheet({
  event,
  now,
  onClose,
}: {
  readonly event: EventCalendarItem | null;
  readonly now: number;
  readonly onClose: () => void;
}) {
  const status = event ? eventStatus(event, now) : 'unscheduled';
  const label =
    event && status === 'active' && event.endsAt === null
      ? '已开始 · 结束待确认'
      : PHASE_LABELS[status];

  return (
    <Sheet open={event !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-[460px]">
        {event ? (
          <>
            <SheetHeader className="gap-2.5 border-b border-border bg-card px-5 py-4 pr-12 text-left">
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary" className="text-xs font-semibold text-primary">
                  {event.category || '官方公告'}
                </Badge>
                <span
                  className={cn(
                    'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium',
                    eventPhaseBadge(status),
                  )}
                >
                  {label}
                </span>
              </div>
              <SheetTitle className="text-lg leading-snug font-bold">
                {displayCalendarTitle(event.title)}
              </SheetTitle>
              <SheetDescription className="sr-only">国服官方活动详情</SheetDescription>
            </SheetHeader>

            <div className="hub-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
              <div className="space-y-1.5 rounded-lg border border-border bg-muted/50 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">活动时间</span>
                  <span className="font-medium text-foreground tabular-nums">
                    {calendarTimeLabel(event)}
                  </span>
                </div>
                {event.endsAt === null && calendarEndCondition(event) ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">结束条件</span>
                    <span className="font-medium text-foreground">
                      {calendarEndCondition(event)}
                    </span>
                  </div>
                ) : null}
                {event.location ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">地点 / 范围</span>
                    <span className="font-medium text-foreground">{event.location}</span>
                  </div>
                ) : null}
              </div>

              {event.description ? (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold tracking-wide text-muted-foreground">
                    公告摘要
                  </h4>
                  <p className="leading-relaxed whitespace-pre-line text-foreground/90">
                    {event.description}
                  </p>
                </div>
              ) : null}
            </div>

            <SheetFooter className="flex-row items-center justify-between gap-2 border-t border-border bg-card px-5 py-3">
              {event.sourceUrl ? (
                <Button size="sm" asChild>
                  <a href={event.sourceUrl} target="_blank" rel="noopener noreferrer">
                    <span>查看官方公告</span>
                    <ArrowUpRight className="size-3.5" aria-hidden="true" />
                  </a>
                </Button>
              ) : (
                <span />
              )}
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                关闭
              </Button>
            </SheetFooter>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function currentMonthKey(day: string, direction: number): string {
  const parts = day.split('-');
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  return new Date(Date.UTC(year, month - 1 + direction, 1)).toISOString().slice(0, 10);
}

export function PublicCalendarPage({
  onBack,
  overlay = false,
  initialEventId,
}: {
  readonly onBack: () => void;
  readonly overlay?: boolean;
  readonly initialEventId?: string;
}) {
  const [state, setState] = useState<DataState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [clock, setClock] = useState(Date.now);
  const [selectedDay, setSelectedDay] = useState(() => chinaToday(Date.now()));
  const [mode, setMode] = useState<DisplayMode>(initialEventId ? 'list' : 'month');
  const [targetId, setTargetId] = useState(initialEventId ?? null);
  const [category, setCategory] = useState('all');
  const [phase, setPhase] = useState<PhaseFilter>('all');
  const [search, setSearch] = useState('');
  const [detailEvent, setDetailEvent] = useState<EventCalendarItem | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/v1/events/calendar', {
          credentials: 'omit',
          redirect: 'error',
          cache: 'no-store',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) throw new Error('official_calendar_unavailable');
        const parsed = eventCalendarResponseSchema.safeParse(await response.json());
        if (!parsed.success) throw new Error('invalid_calendar_contract');
        if (!controller.signal.aborted) {
          saveCachedPublicCalendar(parsed.data);
          setState({
            status: 'loaded',
            data: parsed.data,
            offset: parsed.data.source.stale ? 0 : parsed.data.serverTimeMs - Date.now(),
          });
        }
      } catch {
        if (!controller.signal.aborted) {
          const cached = readCachedPublicCalendar();
          setState(cached ? { status: 'loaded', data: cached, offset: 0 } : { status: 'failed' });
        }
      }
    })();
    return () => controller.abort();
  }, [attempt]);

  const now = state.status === 'loaded' ? clock + state.offset : clock;
  const events = useMemo(() => (state.status === 'loaded' ? state.data.events : []), [state]);
  const overview = useMemo(() => calendarOverview(events, now), [events, now]);
  const categories = useMemo(
    () =>
      [...new Set(events.map((x) => x.category || '官方公告'))].sort((a, b) =>
        a.localeCompare(b, 'zh-CN'),
      ),
    [events],
  );
  const selectedYear = Number(selectedDay.slice(0, 4));
  const selectedMonth = Number(selectedDay.slice(5, 7));
  const days = useMemo(
    () => chinaMonthDays(selectedYear, selectedMonth),
    [selectedYear, selectedMonth],
  );
  const hasFilter = category !== 'all' || phase !== 'all' || search.trim() !== '';
  const filtered = useMemo(
    () =>
      events.filter((event) => {
        if (targetId !== null) return event.id === targetId;
        if (category !== 'all' && (event.category || '官方公告') !== category) return false;
        const status = eventStatus(event, now);
        if (phase === 'all' && status === 'ended') return false;
        if (phase === 'history' && status !== 'ended') return false;
        if (
          phase !== 'all' &&
          phase !== 'history' &&
          !(phase === 'active' && status === 'ending') &&
          status !== phase
        ) {
          return false;
        }
        const term = search.trim().normalize('NFKC').toLowerCase();
        return (
          !term ||
          (event.title + ' ' + event.description + ' ' + event.category)
            .normalize('NFKC')
            .toLowerCase()
            .includes(term)
        );
      }),
    [events, now, phase, category, search, targetId],
  );
  const dayEvents = useMemo(
    () => eventsForChinaDay(filtered, selectedDay),
    [filtered, selectedDay],
  );
  const knownList = useMemo(
    () =>
      filtered.filter(hasKnownStart).sort((a, b) => {
        const aEnded = a.endsAt !== null && a.endsAt < now;
        const bEnded = b.endsAt !== null && b.endsAt < now;
        if (aEnded !== bEnded) return aEnded ? 1 : -1;
        return aEnded
          ? b.endsAt! - a.endsAt!
          : (a.endsAt ?? a.startsAt!) - (b.endsAt ?? b.startsAt!);
      }),
    [filtered, now],
  );
  const unknownList = useMemo(() => filtered.filter((x) => !hasKnownStart(x)), [filtered]);

  const summaryCard = (label: string, count: number, nextPhase: PhaseFilter) => (
    <button
      type="button"
      onClick={() => {
        setMode('list');
        setPhase(nextPhase);
      }}
      className="flex flex-col gap-1 rounded-2xl border border-border/85 bg-card px-4 py-3.5 text-left shadow-2xs transition hover:-translate-y-0.5 hover:border-primary/40 hover:bg-secondary/40"
    >
      <strong className="text-2xl font-bold text-primary tabular-nums">{count}</strong>
      <span className="text-xs text-muted-foreground">{label}</span>
    </button>
  );

  return (
    <div className="space-y-5">
      {targetId ? (
        <output className="block rounded-lg border border-border bg-secondary/50 px-3.5 py-2 text-xs text-foreground">
          已定位所选活动。{' '}
          <Button
            type="button"
            variant="link"
            size="xs"
            onClick={() => setTargetId(null)}
            className="h-auto px-1 py-0"
          >
            查看全部活动
          </Button>
          {state.status === 'loaded' && !events.some((e) => e.id === targetId)
            ? ' 该活动已移除或暂未收录。'
            : ''}
        </output>
      ) : null}

      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {!overlay && (
            <Button type="button" variant="ghost" size="sm" onClick={onBack}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>返回首页</span>
            </Button>
          )}
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--mod-events-bg)] text-[var(--mod-events-fg)]"
            aria-hidden="true"
          >
            <CalendarIcon className="size-4" />
          </span>
          <h2 className="font-serif text-xl font-bold text-foreground">国服活动日历</h2>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={ICAL_URL} title="在日历应用中订阅，不包含未确认日期的活动">
              <CalendarIcon className="size-3.5" aria-hidden="true" />
              <span>订阅日历（ICS）</span>
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setState({ status: 'loading' });
              setAttempt((i) => i + 1);
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>刷新</span>
          </Button>
        </div>
      </header>

      {state.status === 'loading' && (
        <output className="block py-6 text-sm text-muted-foreground">正在加载国服官方活动…</output>
      )}

      {state.status === 'failed' && (
        <p
          className="rounded-lg border border-destructive/30 bg-[var(--status-danger-bg)] px-4 py-3 text-sm text-[var(--status-danger-fg)]"
          role="alert"
        >
          国服活动暂时不可用。{' '}
          <Button
            type="button"
            variant="link"
            size="sm"
            onClick={() => {
              setState({ status: 'loading' });
              setAttempt((i) => i + 1);
            }}
          >
            重试
          </Button>
        </p>
      )}

      {state.status === 'loaded' && (
        <>
          {state.data.source.stale && (
            <output className="block rounded-lg border border-border border-l-4 border-l-[var(--status-warn-fg)] bg-[var(--status-warn-bg)] px-3.5 py-2 text-xs text-[var(--status-warn-fg)]">
              官方源暂时无法更新，当前展示的是历史快照，时间可能已变更。
            </output>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="活动概览">
            {summaryCard('进行中', overview.active.length, 'active')}
            {summaryCard('未来 7 天开始', overview.upcoming.length, 'upcoming')}
            {summaryCard('24 小时内结束', overview.ending.length, 'ending')}
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/40 p-3">
            <fieldset
              className="inline-flex rounded-lg border border-border bg-card p-0.5"
              aria-label="活动视图"
            >
              <button
                type="button"
                aria-pressed={mode === 'month'}
                onClick={() => setMode('month')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition',
                  mode === 'month'
                    ? 'bg-primary font-semibold text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                月历
              </button>
              <button
                type="button"
                aria-pressed={mode === 'list'}
                onClick={() => setMode('list')}
                className={cn(
                  'rounded-md px-3 py-1.5 text-xs font-medium transition',
                  mode === 'list'
                    ? 'bg-primary font-semibold text-primary-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                列表
              </button>
            </fieldset>

            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <span>活动类别</span>
              <NativeSelect
                size="sm"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="all">全部类别</option>
                {categories.map((name) => (
                  <option value={name} key={name}>
                    {name}
                  </option>
                ))}
              </NativeSelect>
            </label>

            <label className="flex min-w-[200px] flex-1 items-center gap-2 text-xs text-muted-foreground">
              <span className="shrink-0">搜索活动</span>
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="名称、关键词"
                className="h-8 text-xs"
              />
            </label>
          </div>

          {mode === 'month' ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(280px,0.9fr)]">
              <Card aria-label="活动月历" className="gap-3 py-4">
                <CardContent className="space-y-3 px-4">
                  <header className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        aria-label="上个月"
                        onClick={() => setSelectedDay(currentMonthKey(selectedDay, -1))}
                      >
                        <ChevronLeft className="size-4" aria-hidden="true" />
                      </Button>
                      <h3 className="min-w-28 text-center text-sm font-bold text-foreground tabular-nums">
                        {selectedYear} 年 {selectedMonth} 月
                      </h3>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-xs"
                        aria-label="下个月"
                        onClick={() => setSelectedDay(currentMonthKey(selectedDay, 1))}
                      >
                        <ChevronRight className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => setSelectedDay(chinaToday(now))}
                      className="text-primary"
                    >
                      今天
                    </Button>
                  </header>

                  <div className="grid grid-cols-7 gap-1">
                    {['日', '一', '二', '三', '四', '五', '六'].map((s) => (
                      <span
                        className="py-1 text-center text-[11px] font-medium text-muted-foreground"
                        key={s}
                      >
                        {s}
                      </span>
                    ))}
                    {days.map((day) => {
                      const count = eventsForChinaDay(filtered, day).length;
                      const outside = day.slice(0, 7) !== selectedDay.slice(0, 7);
                      const isToday = day === chinaToday(now);
                      const isSelected = day === selectedDay;
                      return (
                        <button
                          key={day}
                          type="button"
                          title={day + ' · ' + count + ' 个活动'}
                          aria-label={day + '，' + count + ' 个活动'}
                          aria-pressed={isSelected}
                          onClick={() => setSelectedDay(day)}
                          className={cn(
                            'relative flex min-h-13 flex-col items-start justify-between rounded-xl border p-1.5 text-left text-xs transition',
                            isSelected
                              ? 'border-primary bg-primary/8 font-semibold text-primary ring-1 ring-primary/25'
                              : 'border-border/75 bg-card hover:border-primary/35 hover:bg-muted/60',
                            outside && 'opacity-45',
                          )}
                        >
                          <span className="tabular-nums">{Number(day.slice(8))}</span>
                          {count > 0 && (
                            <small className="rounded bg-primary/10 px-1 text-[10px] font-medium text-primary tabular-nums">
                              {count} 项
                            </small>
                          )}
                          {isToday && (
                            <i
                              aria-label="今天"
                              className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </CardContent>
              </Card>

              <section aria-label="选定日期的活动" className="space-y-3">
                <h3 className="text-sm font-bold text-foreground tabular-nums">
                  {selectedDay} · {dayEvents.length} 项日程
                </h3>
                {dayEvents.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
                    这一天没有已确认时间的活动。
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {dayEvents.map((x) => (
                      <CalendarEvent event={x} now={now} key={x.id} onSelect={setDetailEvent} />
                    ))}
                  </ul>
                )}
                {hasFilter && (
                  <p className="text-xs text-muted-foreground">
                    当前日期结果已应用搜索与类别筛选。
                  </p>
                )}
              </section>
            </div>
          ) : (
            <section aria-label="国服活动列表" className="space-y-3">
              <fieldset
                className="flex flex-wrap gap-1.5"
                aria-label="活动状态筛选"
              >
                {PHASES.map((f) => (
                  <button
                    type="button"
                    key={f.value}
                    aria-pressed={phase === f.value}
                    onClick={() => setPhase(f.value)}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs transition',
                      phase === f.value
                        ? 'border-primary bg-primary font-semibold text-primary-foreground'
                        : 'border-border bg-card text-muted-foreground hover:bg-secondary/60 hover:text-foreground',
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </fieldset>
              <h3 className="text-sm font-bold text-foreground">
                {phase === 'history' ? '历史已结束' : '已确认开始时间的活动'} · {knownList.length} 项
              </h3>
              {knownList.length ? (
                <ul className="space-y-2">
                  {knownList.map((x) => (
                    <CalendarEvent key={x.id} event={x} now={now} onSelect={setDetailEvent} />
                  ))}
                </ul>
              ) : (
                <p className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
                  此筛选条件下暂无已确认日程。
                </p>
              )}
            </section>
          )}

          {unknownList.length > 0 && (
            <details className="rounded-xl border border-border bg-muted/35 p-4 text-xs">
              <summary className="cursor-pointer font-semibold text-foreground select-none">
                尚无可靠起止时间的公告（{unknownList.length}）
              </summary>
              <p className="mt-1.5 text-muted-foreground">
                此类信息只提供原文，无法计算倒计时，也不会进入 ICS 订阅。
              </p>
              <ul className="mt-3 space-y-2">
                {unknownList.map((x) => (
                  <CalendarEvent key={x.id} event={x} now={now} onSelect={setDetailEvent} />
                ))}
              </ul>
            </details>
          )}

          <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
            <span>
              数据来源：{state.data.source.name} · 更新于 {chinaDateTime(state.data.source.checkedAtMs)}
            </span>
            <a
              href={state.data.source.homeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
            >
              <span>核对官方公告</span>
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
          </footer>
        </>
      )}

      <EventDetailSheet event={detailEvent} now={now} onClose={() => setDetailEvent(null)} />
    </div>
  );
}
