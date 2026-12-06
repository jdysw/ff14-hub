import { useState } from 'react';
import { ArrowUpRight, Home, RefreshCw } from 'lucide-react';
import { HOUSING_SOURCE, housingSizes, housingUses, housingWorlds } from '@ff14-hub/shared/housing';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { chinaDateTime } from '../events/public-calendar-utils';
import {
  displayTime,
  housingFilters,
  participation,
  phase,
  plotLocation,
  states,
  useHousing,
} from './housing-state';

const pageSize = 30;

export function HousingBoard() {
  const { world, selection, result, plots, now, changeWorld, changeFilter, reload } = useHousing();
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(plots.length / pageSize));

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mod-housing-bg)] text-[var(--mod-housing-fg)]"
          aria-hidden="true"
        >
          <Home className="size-4.5" />
        </span>
        <p className="text-xs text-muted-foreground">
          查询国服可抽签房源。房源由玩家上报，报名和查看结果请前往游戏内告示牌。
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-muted/40 p-3">
        <label className="grid gap-1 text-xs text-muted-foreground">
          <span>服务器</span>
          <NativeSelect
            size="sm"
            value={world}
            onChange={(event) => {
              changeWorld(event.target.value);
              setPage(0);
            }}
          >
            {Object.entries(housingWorlds).map(([group, worlds]) => (
              <optgroup key={group} label={group}>
                {worlds.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </optgroup>
            ))}
          </NativeSelect>
        </label>

        {housingFilters.map(([key, label, options]) => (
          <label key={key} className="grid gap-1 text-xs text-muted-foreground">
            <span>{label}</span>
            <NativeSelect
              size="sm"
              value={selection[key] ?? ''}
              onChange={(event) => {
                changeFilter(key, event.target.value);
                setPage(0);
              }}
            >
              <option value="">全部</option>
              {options.map((option, index) => (
                <option key={option} value={index}>
                  {option}
                </option>
              ))}
            </NativeSelect>
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={HOUSING_SOURCE}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            <span>数据来源：艾欧泽亚售楼中心</span>
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </a>
          {result && 'fetchedAt' in result && (
            <span className="tabular-nums">获取于 {chinaDateTime(result.fetchedAt)}</span>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={!result}
          onClick={() => {
            setPage(0);
            reload();
          }}
        >
          <RefreshCw className="size-3" aria-hidden="true" />
          <span>刷新</span>
        </Button>
      </div>

      {!result && <output className="block text-sm text-muted-foreground">正在查询房源…</output>}
      {result && 'error' in result && (
        <p
          role="alert"
          className="rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
        >
          暂时无法获取售楼中心数据，请刷新重试。
        </p>
      )}

      {result && 'plots' in result && (
        <>
          <output className="block text-xs font-medium text-foreground tabular-nums">
            {plots.length ? `找到 ${plots.length} 条房源` : '没有符合当前筛选条件的房源。'}
          </output>

          {plots.length > 0 && (
            <section
              className="hub-scroll overflow-x-auto rounded-2xl border border-border/85 bg-card shadow-2xs"
              aria-label="房源列表"
            >
              <Table>
                <TableHeader>
                  <TableRow>
                    {['位置', '尺寸 / 用途', '价格（金币）', '状态', '参与人数', '阶段截止', '房源上报'].map(
                      (label) => (
                        <TableHead key={label}>{label}</TableHead>
                      ),
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {plots.slice(page * pageSize, (page + 1) * pageSize).map((plot) => (
                    <TableRow key={`${plot.Area}-${plot.Slot}-${plot.ID}`}>
                      <TableCell className="font-medium text-foreground">
                        {plotLocation(plot)}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {housingSizes[plot.Size] ?? '待确认'} / {housingUses[plot.RegionType]}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {plot.Price > 0 ? plot.Price.toLocaleString('zh-CN') : '—'}
                      </TableCell>
                      <TableCell>
                        {states[phase(plot, now)]}
                        {plot.State === 2 && plot.UpdateTime > 0 && plot.Winner > 0
                          ? ` · 上报中选号 ${plot.Winner}`
                          : ''}
                      </TableCell>
                      <TableCell className="tabular-nums">{participation(plot)}</TableCell>
                      <TableCell className="text-muted-foreground tabular-nums">
                        {displayTime(plot.EndTime)}
                      </TableCell>
                      <TableCell className="text-muted-foreground tabular-nums">
                        {displayTime(plot.LastSeen)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </section>
          )}

          {pageCount > 1 && (
            <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={page === 0}
                onClick={() => setPage((value) => value - 1)}
              >
                上一页
              </Button>
              <span className="tabular-nums">
                第 {page + 1} / {pageCount} 页
              </span>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={page + 1 >= pageCount}
                onClick={() => setPage((value) => value + 1)}
              >
                下一页
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
