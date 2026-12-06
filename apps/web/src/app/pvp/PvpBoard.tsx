import { useEffect, useState } from 'react';
import { ArrowUpRight, Swords } from 'lucide-react';
import {
  beijingDate,
  beijingHour,
  crystallineAt,
  crystallineSchedule,
  formatPvpCountdown,
  frontlineAt,
  frontlineSchedule,
} from '@ff14-hub/shared/pvp-rotation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useGameData } from '../admin/game-data';

interface PvpBoardProps {
  readonly expanded?: boolean;
  readonly onOpenDetail?: () => void;
}

function useRotationClock(): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 1_000);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, []);
  return now;
}

/** 首页只保留两种 PVP 当前地图；详情继承网站统一的原位展开/收起交互。 */
export function PvpBoard({ expanded = false, onOpenDetail }: PvpBoardProps) {
  const now = useRotationClock();
  const rules = useGameData().pvp;
  const frontline = frontlineAt(now, rules);
  const crystal = crystallineAt(now, rules);
  const countdownFrontline = formatPvpCountdown(frontline.changesAt, now);
  const countdownCrystal = formatPvpCountdown(crystal.changesAt, now);
  const tomorrow = beijingDate(frontline.changesAt);

  if (!expanded) {
    return (
      <Card
        role="region"
        className="pvp-board pvp-board--home gap-3 py-4"
        aria-label="PVP 战场地图轮换"
        data-testid="pvp-board"
      >
        <CardHeader className="flex flex-row items-center justify-between gap-2 px-5 pb-0">
          <div className="flex items-center gap-2.5">
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--mod-pvp-bg)] text-[var(--mod-pvp-fg)]"
              aria-hidden="true"
            >
              <Swords className="size-4" />
            </span>
            <h2 className="font-serif text-[21px] leading-tight font-bold text-foreground">
              PVP 战场
            </h2>
          </div>
          {onOpenDetail ? (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={onOpenDetail}
              className="text-primary"
            >
              <span>完整轮换</span>
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Button>
          ) : null}
        </CardHeader>

        <CardContent className="px-5">
          <div className="pvp-board__current grid grid-cols-1 divide-y divide-border/80 group-data-[wide=true]/slot:grid-cols-2 group-data-[wide=true]/slot:gap-6 group-data-[wide=true]/slot:divide-y-0">
            {[
              {
                name: '纷争前线',
                status: frontline,
                countdown: countdownFrontline,
                tone: 'bg-[var(--pvp-frontline-bg)] text-[var(--pvp-frontline-fg)]',
                nextPrefix: '下轮',
              },
              {
                name: '水晶冲突',
                status: crystal,
                countdown: countdownCrystal,
                tone: 'bg-[var(--pvp-crystal-bg)] text-[var(--pvp-crystal-fg)]',
                nextPrefix: '下张',
              },
            ].map((item) => (
              <article
                className="flex items-start justify-between gap-3 py-3 first:pt-1 last:pb-1 group-data-[wide=true]/slot:rounded-xl group-data-[wide=true]/slot:border group-data-[wide=true]/slot:border-border group-data-[wide=true]/slot:bg-muted/35 group-data-[wide=true]/slot:p-4"
                key={item.name}
              >
                <div className="min-w-0 space-y-1">
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
                      item.tone,
                    )}
                  >
                    {item.name}
                  </span>
                  <strong className="block text-[15px] leading-snug font-bold text-foreground">
                    {item.status.current}
                  </strong>
                  <p className="text-xs text-muted-foreground">
                    {item.nextPrefix}：{item.status.next}
                  </p>
                </div>
                <div className="min-w-[90px] shrink-0 rounded-xl border border-border/65 bg-muted/40 px-2.5 py-1.5 text-right">
                  <span className="block text-[11px] text-muted-foreground">距换图</span>
                  <strong className="block text-sm font-bold text-primary tabular-nums">
                    {item.countdown}
                  </strong>
                  <small className="block text-[11px] text-muted-foreground tabular-nums">
                    北京时间 {beijingHour(item.status.changesAt)}
                  </small>
                </div>
              </article>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <section
      className="pvp-board pvp-board--expanded space-y-6"
      aria-label="PVP 战场地图轮换"
      data-testid="pvp-board"
    >
      <header className="flex items-center gap-3">
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mod-pvp-bg)] text-[var(--mod-pvp-fg)]"
          aria-hidden="true"
        >
          <Swords className="size-4.5" />
        </span>
        <div>
          <h3 className="font-serif text-xl font-bold text-foreground">PVP 地图轮换</h3>
          <p className="text-xs text-muted-foreground">自动按北京时间计算，无需刷新页面。</p>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="gap-3 border-t-2 border-t-[var(--pvp-frontline-fg)] py-4">
          <CardContent className="space-y-2 px-5">
            <div className="flex items-center justify-between gap-2">
              <Badge className="bg-[var(--pvp-frontline-bg)] text-[var(--pvp-frontline-fg)] hover:bg-[var(--pvp-frontline-bg)]">
                纷争前线
              </Badge>
              <span className="text-xs text-muted-foreground tabular-nums">
                北京时间 {beijingHour(frontline.changesAt)} 轮换
              </span>
            </div>
            <strong className="block text-xl font-bold text-foreground">{frontline.current}</strong>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <span className="text-muted-foreground">
                下轮：{frontline.next} · 北京时间 {beijingHour(frontline.changesAt)}
              </span>
              <span
                className="font-bold text-primary tabular-nums"
                title="距下一张地图"
              >
                {countdownFrontline}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="gap-3 border-t-2 border-t-[var(--pvp-crystal-fg)] py-4">
          <CardContent className="space-y-2 px-5">
            <div className="flex items-center justify-between gap-2">
              <Badge className="bg-[var(--pvp-crystal-bg)] text-[var(--pvp-crystal-fg)] hover:bg-[var(--pvp-crystal-bg)]">
                水晶冲突
              </Badge>
              <span className="text-xs text-muted-foreground tabular-nums">
                每 {rules.crystalline.period / 60000} 分钟
              </span>
            </div>
            <strong className="block text-xl font-bold text-foreground">{crystal.current}</strong>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <span className="text-muted-foreground">
                下张：{crystal.next} · 北京时间 {beijingHour(crystal.changesAt)}
              </span>
              <span
                className="font-bold text-primary tabular-nums"
                title="距下一张地图"
              >
                {countdownCrystal}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <Card aria-label="纷争前线未来八天" className="gap-3 py-4 shadow-none">
          <CardContent className="space-y-3 px-5">
            <div>
              <h3 className="text-sm font-bold text-foreground">纷争前线 · 未来 8 天</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                每日北京时间 23:00 更换地图，下一次为 {tomorrow} 23:00。
              </p>
            </div>
            <ol className="divide-y divide-border/75 text-xs">
              {frontlineSchedule(now, 8, rules).map((entry, index) => (
                <li
                  key={entry.startsAt}
                  aria-current={index === 0 ? 'time' : undefined}
                  className={cn(
                    'flex items-center justify-between gap-3 py-2',
                    index === 0 && '-mx-2 rounded-lg bg-primary/6 px-2 font-semibold text-primary',
                  )}
                >
                  <span className="text-muted-foreground tabular-nums">
                    {entry.date} {beijingHour(entry.startsAt)} {index === 0 ? '（本轮）' : ''}
                  </span>
                  <span className="text-foreground">{entry.current}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        <Card aria-label="水晶冲突未来八小时" className="gap-3 py-4 shadow-none">
          <CardContent className="space-y-3 px-5">
            <div>
              <h3 className="text-sm font-bold text-foreground">水晶冲突 · 接下来 8 小时</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                每小时整点切换；时间均为北京时间。
              </p>
            </div>
            <ol className="divide-y divide-border/75 text-xs">
              {crystallineSchedule(now, 8, rules).map((entry, index) => (
                <li
                  key={entry.startsAt}
                  aria-current={index === 0 ? 'time' : undefined}
                  className={cn(
                    'flex items-center justify-between gap-3 py-2',
                    index === 0 && '-mx-2 rounded-lg bg-primary/6 px-2 font-semibold text-primary',
                  )}
                >
                  <span className="text-muted-foreground tabular-nums">
                    {entry.date} {entry.startHour}–{entry.endHour}
                  </span>
                  <span className="text-foreground">{entry.current}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-muted-foreground">
        基于当前提供的轮换顺序和 2026-10-21 锚点推算；若官方调整地图轮换或维护规则，需要校准时间表。
      </p>
    </section>
  );
}
