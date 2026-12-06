/** 首页只显示值得关注的近期日程；完整历史、筛选与日期选择放入独立活动中心。 */
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Calendar, RefreshCw } from 'lucide-react';
import {
  eventCalendarResponseSchema,
  type EventCalendarItem,
  type EventCalendarResponse,
} from '@ff14-hub/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import {
  calendarCountdown,
  calendarEndCondition,
  calendarOverview,
  calendarTimeLabel,
  chinaDateTime,
  displayCalendarTitle,
  eventStatus,
  SOON_MS,
  type CalendarPhase,
} from '../events/public-calendar-utils';
import { readCachedPublicCalendar, saveCachedPublicCalendar } from '../local/public-calendar-cache';

export const HOME_EVENT_LIMIT = 4;
export const HOME_CALENDAR_POLL_MS = 15 * 60_000;

/**
 * 列表包含全部有效日程；界面最多同时显示 4 项，其余在列表内滚动。
 * 无可靠起止时间的公告不能计算倒计时，在完整活动日历中单独查看。
 */
export function homeEventHighlights(
  items: readonly EventCalendarItem[],
  now: number,
): EventCalendarItem[] {
  const rank = (item: EventCalendarItem) => {
    const status = eventStatus(item, now);
    if (status === 'ending') return 0;
    if (status === 'upcoming' && item.startsAt! <= now + SOON_MS) return 1;
    if (status === 'active') return 2;
    return 3;
  };
  return items
    .filter((item) => ['upcoming', 'active', 'ending'].includes(eventStatus(item, now)))
    .sort((a, b) => {
      const diff = rank(a) - rank(b);
      if (diff) return diff;
      const targetA = a.startsAt! > now ? a.startsAt! : (a.endsAt ?? Number.POSITIVE_INFINITY);
      const targetB = b.startsAt! > now ? b.startsAt! : (b.endsAt ?? Number.POSITIVE_INFINITY);
      return targetA - targetB || a.id.localeCompare(b.id);
    });
}

type ViewState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | { readonly kind: 'ready'; readonly value: EventCalendarResponse; readonly offset: number };

const EVENT_PHASE_LABELS: Record<CalendarPhase, string> = {
  ending: '即将结束',
  active: '进行中',
  upcoming: '即将开始',
  ended: '已结束',
  unscheduled: '待核实公告',
};

const EMPTY_PHASE_LABELS = {
  active: '目前没有已确认时间的进行中活动，可切换“未来活动”查看。',
  upcoming: '目前没有已确认时间的未来活动。',
};

function eventCountdownTarget(status: CalendarPhase, item: EventCalendarItem): number | null {
  if (status === 'upcoming') return item.startsAt;
  if (status === 'active' || status === 'ending') return item.endsAt;
  return null;
}

function eventCountdownHeading(status: CalendarPhase, target: number | null): string {
  if (target === null) return status === 'active' ? '结束待确认' : '时间待确认';
  return status === 'upcoming' ? '距开始' : '距结束';
}

function OfficialEventEndTime({ item }: { readonly item: EventCalendarItem }) {
  if (item.endsAt === null) return <>结束：{calendarEndCondition(item) ?? '时间待确认'}</>;
  return (
    <>
      <span>结束：</span>
      <time dateTime={new Date(item.endsAt).toISOString()}>{chinaDateTime(item.endsAt)}</time>
    </>
  );
}

function phaseBadgeTone(status: CalendarPhase): string {
  if (status === 'ending') return 'bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]';
  if (status === 'upcoming') return 'bg-[var(--fish-soon-bg)] text-[var(--fish-soon-fg)]';
  return 'bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]';
}

function OfficialEventSummary({
  item,
  now,
}: {
  readonly item: EventCalendarItem;
  readonly now: number;
}) {
  const status = eventStatus(item, now);
  const target = eventCountdownTarget(status, item);
  const label =
    status === 'active' && item.endsAt === null
      ? '已开始 · 结束待确认'
      : EVENT_PHASE_LABELS[status];

  const accentTone =
    status === 'ending'
      ? 'border-l-[var(--status-warn-fg)]'
      : status === 'upcoming'
        ? 'border-l-[var(--fish-soon-fg)]'
        : 'border-l-[var(--status-ok-fg)]';

  return (
    <li
      className={cn(
        'home-official-event flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-l-2 border-border/80 py-3 pr-1 pl-3 transition-colors hover:bg-muted/30 last:border-b-0',
        accentTone,
      )}
    >
      <div className="home-official-event__main min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="text-[11px] font-semibold text-primary">
            {item.category || '官方公告'}
          </Badge>
          <span
            className={cn(
              'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium',
              phaseBadgeTone(status),
            )}
          >
            {label}
          </span>
        </div>
        <h3 className="text-[15px] leading-snug font-semibold text-foreground">
          {item.sourceUrl ? (
            <a
              href={item.sourceUrl}
              rel="noopener noreferrer"
              target="_blank"
              className="hover:text-primary hover:underline hover:underline-offset-4"
            >
              {displayCalendarTitle(item.title)}
            </a>
          ) : (
            displayCalendarTitle(item.title)
          )}
        </h3>
        <p className="text-[11px] text-muted-foreground">{calendarTimeLabel(item)}</p>
      </div>

      <div
        className="home-official-event__timer min-w-[92px] shrink-0 rounded-xl border border-border/65 bg-muted/40 px-2.5 py-1.5 text-right"
        aria-label={target === null ? label : label + calendarCountdown(target, now)}
      >
        <div className="text-[11px] text-muted-foreground">
          {eventCountdownHeading(status, target)}
        </div>
        <strong className="block text-sm font-bold text-primary tabular-nums">
          {target === null ? '—' : calendarCountdown(target, now)}
        </strong>
        <small className="home-official-event__end block text-[11px] text-muted-foreground tabular-nums" title="北京时间">
          <OfficialEventEndTime item={item} />
        </small>
      </div>
    </li>
  );
}

export function HomeOfficialEvents({
  onOpenCalendar,
}: {
  readonly onOpenCalendar: () => void;
}) {
  const [state, setState] = useState<ViewState>({ kind: 'loading' });
  const [refresh, setRefresh] = useState(0);
  const [clock, setClock] = useState(Date.now);
  const [phase, setPhase] = useState<'active' | 'upcoming'>('active');

  useEffect(() => {
    const update = () => setClock(Date.now());
    const id = window.setInterval(update, 1_000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let sequence = 0;
    let lastRequestedAt = 0;
    const load = async () => {
      lastRequestedAt = Date.now();
      const current = ++sequence;
      try {
        const response = await fetch('/api/v1/events/calendar', {
          method: 'GET',
          credentials: 'omit',
          redirect: 'error',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('calendar_unavailable');
        const data: unknown = await response.json();
        const parsed = eventCalendarResponseSchema.safeParse(data);
        if (!parsed.success) throw new Error('calendar_contract_error');
        if (!controller.signal.aborted && current === sequence) {
          saveCachedPublicCalendar(parsed.data);
          setState({
            kind: 'ready',
            value: parsed.data,
            offset: parsed.data.source.stale ? 0 : parsed.data.serverTimeMs - Date.now(),
          });
        }
      } catch {
        if (!controller.signal.aborted && current === sequence) {
          setState((previous) => {
            if (previous.kind === 'ready') {
              return {
                ...previous,
                value: {
                  ...previous.value,
                  source: { ...previous.value.source, stale: true },
                },
                offset: 0,
              };
            }
            const cached = readCachedPublicCalendar();
            return cached ? { kind: 'ready', value: cached, offset: 0 } : { kind: 'error' };
          });
        }
      }
    };
    void load();
    const visibleRefresh = () => {
      if (document.visibilityState !== 'hidden' && Date.now() - lastRequestedAt >= HOME_CALENDAR_POLL_MS) {
        void load();
      }
    };
    const timer = window.setInterval(visibleRefresh, HOME_CALENDAR_POLL_MS);
    document.addEventListener('visibilitychange', visibleRefresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', visibleRefresh);
    };
  }, [refresh]);

  const now = state.kind === 'ready' ? clock + state.offset : clock;
  const overview = useMemo(
    () => calendarOverview(state.kind === 'ready' ? state.value.events : [], now),
    [state, now],
  );
  // 不截断数据；4 项的可视窗口由列表滚动控制。
  const allEvents = state.kind === 'ready' ? state.value.events : [];
  const highlights = homeEventHighlights(allEvents, now);
  const activeCount = highlights.filter((item) => item.startsAt! <= now).length;
  const upcomingCount = highlights.length - activeCount;
  const important = highlights.filter((item) =>
    phase === 'active' ? item.startsAt! <= now : item.startsAt! > now,
  );
  const reload = () => {
    setRefresh((value) => value + 1);
  };

  return (
    <Card
      role="region"
      className="home-official gap-3 py-4"
      aria-label="国服官方活动"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-5 pb-0">
        <div className="flex items-center gap-2.5">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--mod-events-bg)] text-[var(--mod-events-fg)]"
            aria-hidden="true"
          >
            <Calendar className="size-4" />
          </span>
          <h2 className="font-serif text-[21px] leading-tight font-bold text-foreground">
            国服活动
          </h2>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onOpenCalendar}
            className="text-primary"
          >
            <span>完整日历</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={reload}
            aria-label="刷新活动"
            title="刷新"
            className="text-muted-foreground hover:text-primary"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-3 px-5">
        <fieldset
          className="inline-flex rounded-xl border border-border/80 bg-muted/75 p-0.5"
          aria-label="首页活动切换"
        >
          <button
            type="button"
            aria-label="进行中活动"
            aria-pressed={phase === 'active'}
            onClick={() => setPhase('active')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition',
              phase === 'active'
                ? 'bg-card font-semibold text-primary shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <span>进行中活动</span>
            {state.kind === 'ready' && (
              <span
                aria-hidden="true"
                className={cn(
                  'rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular-nums',
                  phase === 'active'
                    ? 'bg-primary/12 text-primary'
                    : 'bg-background/80 text-muted-foreground',
                )}
              >
                {activeCount}
              </span>
            )}
          </button>
          <button
            type="button"
            aria-label="未来活动"
            aria-pressed={phase === 'upcoming'}
            onClick={() => setPhase('upcoming')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium transition',
              phase === 'upcoming'
                ? 'bg-card font-semibold text-primary shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <span>未来活动</span>
            {state.kind === 'ready' && (
              <span
                aria-hidden="true"
                className={cn(
                  'rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular-nums',
                  phase === 'upcoming'
                    ? 'bg-primary/12 text-primary'
                    : 'bg-background/80 text-muted-foreground',
                )}
              >
                {upcomingCount}
              </span>
            )}
          </button>
        </fieldset>

        {state.kind === 'loading' && (
          <output className="block py-4 text-xs text-muted-foreground">正在获取最新活动…</output>
        )}

        {state.kind === 'error' && (
          <div
            className="flex flex-wrap items-center gap-2 rounded-lg border border-destructive/30 bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
            role="alert"
          >
            <span>活动暂时无法加载。</span>
            <Button type="button" variant="link" size="xs" onClick={reload} className="h-auto p-0">
              重试
            </Button>
            <Button
              type="button"
              variant="link"
              size="xs"
              onClick={onOpenCalendar}
              className="h-auto p-0"
            >
              打开活动中心
            </Button>
          </div>
        )}

        {state.kind === 'ready' && (
          <>
            {state.value.source.stale && (
              <output className="block rounded-md bg-[var(--status-warn-bg)] px-2.5 py-1.5 text-[11px] text-[var(--status-warn-fg)]">
                当前展示缓存数据，官方活动可能已有变更。
              </output>
            )}

            <div className="sr-only" aria-label="国服活动摘要">
              <button type="button" onClick={onOpenCalendar}>
                {overview.active.length} 进行中
              </button>
              <button type="button" onClick={onOpenCalendar}>
                {overview.upcoming.length} 未来 7 天开始
              </button>
              <button type="button" onClick={onOpenCalendar}>
                {overview.ending.length} 24 小时内结束
              </button>
            </div>

            {important.length === 0 && (
              <p className="py-4 text-xs text-muted-foreground">{EMPTY_PHASE_LABELS[phase]}</p>
            )}

            {important.length > 0 && (
              <ul
                key={phase}
                tabIndex={0}
                aria-label="国服活动列表"
                className="home-official__list hub-scroll max-h-[340px] overflow-y-auto pr-1 focus-visible:rounded-md group-data-[wide=true]/slot:grid group-data-[wide=true]/slot:grid-cols-2 group-data-[wide=true]/slot:gap-x-6"
              >
                {important.map((item) => (
                  <OfficialEventSummary key={item.id} item={item} now={now} />
                ))}
              </ul>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
