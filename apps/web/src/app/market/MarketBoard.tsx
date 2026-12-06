import { useEffect, useState } from 'react';
import { ArrowUpRight, Coins, RefreshCw, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import {
  keyedMarketRows,
  loadMarketCenters,
  loadMarketData,
  marketSummary,
  searchMarketItems,
  type MarketCenter,
  type MarketData,
  type MarketItem,
  type Quality,
} from './universalis';

function preferences(): { scope: string; quality: Quality } {
  try {
    const value: unknown = JSON.parse(
      localStorage.getItem('ff14-hub:market-preferences:v1') ?? 'null',
    );
    if (value && typeof value === 'object') {
      const record = value as Record<string, unknown>;
      return {
        scope:
          typeof record['scope'] === 'string' && record['scope'].length <= 60
            ? record['scope']
            : '陆行鸟',
        quality: record['quality'] === 'hq' || record['quality'] === 'nq' ? record['quality'] : 'all',
      };
    }
  } catch {
    /* Optional preferences; storage may be disabled. */
  }
  return { scope: '陆行鸟', quality: 'all' };
}

function failure(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError') return '查询超时，请稍后重试。';
    if (error.name === 'TypeError') return '无法连接行情服务，请检查网络后重试。';
    return error.message;
  }
  return '查询失败，请重试。';
}

const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });
const regionNames: Record<string, string> = {
  中国: '国服',
  Japan: '日本',
  Europe: '欧洲',
  'North-America': '北美',
  Oceania: '大洋洲',
  한국: '韩服',
  繁中服: '繁中服',
};

function time(timestamp: number) {
  if (!timestamp || !Number.isFinite(new Date(timestamp).getTime())) return '时间未知';
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(timestamp);
}

function remember(scope: string, quality: Quality) {
  try {
    localStorage.setItem('ff14-hub:market-preferences:v1', JSON.stringify({ scope, quality }));
  } catch {
    /* Optional preference only. */
  }
}

type PriceView = 'listings' | 'sales';

function PriceTable({
  data,
  view,
  scopeLabel,
}: Readonly<{ data: MarketData; view: PriceView; scopeLabel: string }>) {
  const [limit, setLimit] = useState(10);
  const rows =
    view === 'listings'
      ? [...data.listings].sort((a, b) => a.pricePerUnit - b.pricePerUnit)
      : [...data.recentHistory].sort((a, b) => b.timestamp - a.timestamp);

  if (!rows.length) {
    return (
      <div className="flex flex-col items-center gap-1.5 rounded-xl border border-dashed border-border bg-muted/40 py-8 text-center">
        <Search className="size-5 text-muted-foreground" aria-hidden="true" />
        <h4 className="text-sm font-semibold text-foreground">
          {view === 'listings' ? '暂无在售记录' : '暂无近期成交'}
        </h4>
        <p className="text-xs text-muted-foreground">试试选择“全大区”或其他品质。</p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="rounded-lg border border-border bg-card">
        <Table>
          <caption className="visually-hidden">
            {view === 'listings'
              ? '按单价从低到高排列的在售快照'
              : '按成交时间从新到旧排列的成交记录'}
            ，时间为北京时间，金额未含购买税费
          </caption>
          <TableHeader>
            <TableRow>
              <TableHead>{view === 'listings' ? '服务器 / 品质' : '成交时间 / 品质'}</TableHead>
              <TableHead className="text-right">单价 Gil</TableHead>
              <TableHead className="text-right">数量</TableHead>
              <TableHead className="text-right">合计 Gil</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {keyedMarketRows(rows)
              .slice(0, limit)
              .map(({ row, key }) => (
                <TableRow key={key}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span>
                        {'timestamp' in row ? time(row.timestamp * 1000) : (row.worldName ?? scopeLabel)}
                      </span>
                      <Badge
                        variant={row.hq ? 'default' : 'secondary'}
                        className="px-1.5 py-0 text-[10px]"
                      >
                        {row.hq ? 'HQ' : 'NQ'}
                      </Badge>
                    </div>
                    {'lastReviewTime' in row && row.lastReviewTime ? (
                      <small className="block text-[11px] text-muted-foreground tabular-nums">
                        记录于 {time(row.lastReviewTime * 1000)}
                      </small>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right font-semibold text-foreground tabular-nums">
                    {number.format(row.pricePerUnit)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {number.format(row.quantity)}
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">
                    {number.format(row.pricePerUnit * row.quantity)}
                  </TableCell>
                </TableRow>
              ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">
          已展示 {Math.min(limit, rows.length)} / {rows.length} 条
          {view === 'listings' ? ' · 单价从低到高' : ' · 最新成交在前'}
        </span>
        {limit < rows.length ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => setLimit((value) => value + 10)}
          >
            再显示 {Math.min(10, rows.length - limit)} 条
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function MarketResults({
  item,
  data,
  scopeLabel,
  onRefresh,
}: Readonly<{
  item: MarketItem;
  data: MarketData;
  scopeLabel: string;
  onRefresh: () => void;
}>) {
  const summary = marketSummary(data);
  const [now] = useState(Date.now);
  const [view, setView] = useState<PriceView>('listings');
  const old = !data.lastUploadTime || now - data.lastUploadTime > 7200000;

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 p-4">
        <div className="flex items-center gap-3">
          {item.icon ? (
            <img
              src={item.icon}
              alt=""
              width={44}
              height={44}
              referrerPolicy="no-referrer"
              onError={(event) => {
                event.currentTarget.hidden = true;
              }}
              className="size-11 rounded-lg border border-border bg-card object-contain"
            />
          ) : null}
          <div>
            <h3 className="text-lg font-bold text-foreground">{item.name}</h3>
            <span className="text-xs text-muted-foreground">{scopeLabel} · 玩家上传快照</span>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRefresh}
          title="重新读取行情快照"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          <span>刷新</span>
        </Button>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="gap-1 border-t-2 border-t-[var(--mod-market-fg)] py-3.5">
          <CardContent className="space-y-1 px-4">
            <span className="text-xs text-muted-foreground">当前记录最低单价</span>
            <strong className="block text-xl font-bold text-primary tabular-nums">
              {summary.minimum === null ? '暂无在售' : number.format(summary.minimum)}
              {summary.minimum === null ? null : <small className="text-xs font-medium"> Gil</small>}
            </strong>
            <small className="block text-[11px] text-muted-foreground">本次返回的在售价格</small>
          </CardContent>
        </Card>
        <Card className="gap-1 border-t-2 border-t-primary/45 py-3.5">
          <CardContent className="space-y-1 px-4">
            <span className="text-xs text-muted-foreground">近期成交中位单价</span>
            <strong className="block text-xl font-bold text-foreground tabular-nums">
              {summary.median === null ? '暂无成交' : number.format(summary.median)}
              {summary.median === null ? null : <small className="text-xs font-medium"> Gil</small>}
            </strong>
            <small className="block text-[11px] text-muted-foreground">
              参考实际成交，避免只看挂牌价
            </small>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="tabular-nums">最近上传：{time(data.lastUploadTime)} · 北京时间</span>
        <a
          href={
            'https://universalis.app/market/' + item.id + '?server=' + encodeURIComponent(scopeLabel)
          }
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
        >
          <span>Universalis 原站 ↗</span>
        </a>
      </div>

      {old ? (
        <output className="block rounded-lg border border-border border-l-4 border-l-[var(--status-warn-fg)] bg-[var(--status-warn-bg)] px-3.5 py-2 text-xs text-[var(--status-warn-fg)]">
          快照已超过两小时或尚无上传时间，价格可能已变化。
        </output>
      ) : null}

      <fieldset className="inline-flex rounded-xl border border-border/80 bg-muted/75 p-0.5">
        <legend className="visually-hidden">行情记录类型</legend>
        <button
          type="button"
          aria-pressed={view === 'listings'}
          onClick={() => setView('listings')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition',
            view === 'listings'
              ? 'bg-card font-semibold text-primary shadow-2xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <span>当前在售</span>
          <span className="tabular-nums opacity-75">{data.listings.length}</span>
        </button>
        <button
          type="button"
          aria-pressed={view === 'sales'}
          onClick={() => setView('sales')}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition',
            view === 'sales'
              ? 'bg-card font-semibold text-primary shadow-2xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <span>近期成交</span>
          <span className="tabular-nums opacity-75">{data.recentHistory.length}</span>
        </button>
      </fieldset>

      <PriceTable key={view} data={data} view={view} scopeLabel={scopeLabel} />

      <p className="text-[11px] text-muted-foreground">
        最多读取 40 条在售、30 条成交。单价和合计均未含购买税费；数据由玩家上传，可能存在延迟。
      </p>
    </div>
  );
}

function useMarketSearch(query: string, retry: number) {
  const key = JSON.stringify([query, retry]);
  const [result, setResult] = useState<{ key: string; items: MarketItem[]; error: string }>({
    key: '',
    items: [],
    error: '',
  });
  useEffect(() => {
    const controller = new AbortController();
    if (query.trim()) {
      void searchMarketItems(query, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) setResult({ key, items, error: '' });
        })
        .catch((error) => {
          if (!controller.signal.aborted) setResult({ key, items: [], error: failure(error) });
        });
    }
    return () => controller.abort();
  }, [query, key]);
  const current = result.key === key;
  const hasQuery = Boolean(query.trim());
  return {
    items: current ? result.items : [],
    searching: hasQuery && !current,
    searched: hasQuery && current && !result.error,
    error: current ? result.error : '',
  };
}

function useMarketSnapshot(
  selected: MarketItem | null,
  scope: string,
  quality: Quality,
  refresh: number,
) {
  const key = JSON.stringify([selected?.id, scope, quality, refresh]);
  const [result, setResult] = useState<{ key: string; data: MarketData | null; error: string }>({
    key: '',
    data: null,
    error: '',
  });
  useEffect(() => {
    const controller = new AbortController();
    if (selected && scope) {
      void loadMarketData(scope, selected.id, quality, controller.signal, refresh > 0)
        .then((data) => {
          if (!controller.signal.aborted) setResult({ key, data, error: '' });
        })
        .catch((error) => {
          if (!controller.signal.aborted) setResult({ key, data: null, error: failure(error) });
        });
    }
    return () => controller.abort();
  }, [selected, scope, quality, refresh, key]);
  const current = result.key === key;
  return {
    data: current ? result.data : null,
    error: current ? result.error : '',
    loading: Boolean(selected && scope) && !current,
  };
}

function resolveMarketScope(centers: readonly MarketCenter[], scope: string) {
  const center =
    centers.find(
      (item) => item.name === scope || item.worlds.some((world) => String(world.id) === scope),
    ) ??
    centers.find((item) => item.region === '中国') ??
    centers[0];
  const active = center?.worlds.some((world) => String(world.id) === scope)
    ? scope
    : (center?.name ?? '');
  return {
    center,
    scope: active,
    label: center?.worlds.find((world) => String(world.id) === active)?.name ?? active,
  };
}

export function MarketBoard({ initialQuery = '' }: Readonly<{ initialQuery?: string }>) {
  const [saved] = useState(preferences);
  const [scope, setScope] = useState(saved.scope);
  const [quality, setQuality] = useState<Quality>(saved.quality);
  const [metadataRetry, setMetadataRetry] = useState(0);
  const [metadata, setMetadata] = useState<{
    key: number;
    centers: MarketCenter[];
    error: string;
  }>({ key: 0, centers: [], error: '' });
  const centers = metadata.centers;
  const metadataError = metadata.key === metadataRetry ? metadata.error : '';
  const [input, setInput] = useState(initialQuery);
  const [query, setQuery] = useState(initialQuery);
  const [searchRetry, setSearchRetry] = useState(0);
  const { items, searching, searched, error: searchError } = useMarketSearch(query, searchRetry);
  const [selection, setSelection] = useState<MarketItem | null>(null);
  const selected =
    items.find((item) => item.id === selection?.id) ??
    items.find((item) => item.name === query.trim()) ??
    (items.length === 1 ? items[0]! : null);
  const [refresh, setRefresh] = useState(0);
  const { center: activeCenter, scope: activeScope, label: scopeLabel } = resolveMarketScope(
    centers,
    scope,
  );
  const { data, error: dataError, loading } = useMarketSnapshot(
    selected,
    activeScope,
    quality,
    refresh,
  );
  const chooseScope = (next: string) => {
    setScope(next);
    remember(next, quality);
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadMarketCenters(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setMetadata({ key: metadataRetry, centers: value, error: '' });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setMetadata({ key: metadataRetry, centers: [], error: failure(error) });
        }
      });
    return () => controller.abort();
  }, [metadataRetry]);

  return (
    <section className="space-y-4" aria-label="Universalis 市场行情">
      <header className="flex items-center gap-3">
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mod-market-bg)] text-[var(--mod-market-fg)]"
          aria-hidden="true"
        >
          <Coins className="size-4.5" />
        </span>
        <div>
          <h3 className="font-serif text-xl font-bold text-foreground">物品查价</h3>
          <p className="text-xs text-muted-foreground">输入简体中文物品名，查本服价格或跨服比价。</p>
        </div>
      </header>

      <form
        className="flex flex-wrap items-center gap-2"
        role="search"
        aria-label="物品搜索"
        aria-busy={searching}
        onSubmit={(event) => {
          event.preventDefault();
          setSelection(null);
          setQuery(input.trim());
          setSearchRetry((value) => value + 1);
        }}
      >
        <label className="visually-hidden" htmlFor="market-detail-query">
          物品名称
        </label>
        <div className="relative min-w-[200px] flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="market-detail-query"
            type="search"
            value={input}
            maxLength={80}
            required
            onChange={(event) => setInput(event.target.value)}
            placeholder="输入物品名称，例如：火之碎晶"
            autoComplete="off"
            className="pl-9"
          />
        </div>
        <Button type="submit" disabled={searching || !input.trim()}>
          {searching ? '搜索中…' : '查价格'}
        </Button>
      </form>

      <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-border bg-muted/40 p-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="grid gap-1 text-xs text-muted-foreground">
            <span>大区 / 数据中心</span>
            <NativeSelect
              size="sm"
              value={activeCenter?.name ?? ''}
              disabled={!centers.length}
              onChange={(event) => chooseScope(event.target.value)}
            >
              {!centers.length ? <option value="">读取中…</option> : null}
              {[...centers]
                .sort((a, b) => Number(b.region === '中国') - Number(a.region === '中国'))
                .map((center) => (
                  <option key={center.name} value={center.name}>
                    {regionNames[center.region] ?? center.region} · {center.name}
                  </option>
                ))}
            </NativeSelect>
          </label>

          <label className="grid gap-1 text-xs text-muted-foreground">
            <span>服务器</span>
            <NativeSelect
              size="sm"
              value={activeScope}
              disabled={!activeCenter}
              onChange={(event) => chooseScope(event.target.value)}
            >
              <option value={activeCenter?.name ?? ''}>全大区（跨服）</option>
              {activeCenter?.worlds.map((world) => (
                <option key={world.id} value={world.id}>
                  {world.name}
                </option>
              ))}
            </NativeSelect>
          </label>
        </div>

        <fieldset className="flex flex-wrap items-center gap-1.5">
          <legend className="visually-hidden">品质</legend>
          {(
            [
              ['all', '全部'],
              ['nq', '普通 NQ'],
              ['hq', '高品质 HQ'],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-pressed={quality === value}
              onClick={() => {
                setQuality(value);
                remember(activeScope || scope, value);
              }}
              className={cn(
                'rounded-md border px-2.5 py-1 text-xs font-medium transition',
                quality === value
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </fieldset>
      </div>

      {metadataError ? (
        <p
          className="rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
          role="alert"
        >
          {metadataError}{' '}
          <button
            type="button"
            onClick={() => setMetadataRetry((value) => value + 1)}
            className="font-semibold underline"
          >
            重新读取服务器
          </button>
        </p>
      ) : null}

      {searchError ? (
        <p
          className="rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
          role="alert"
        >
          {searchError}{' '}
          <button
            type="button"
            onClick={() => setSearchRetry((value) => value + 1)}
            className="font-semibold underline"
          >
            重试搜索
          </button>
        </p>
      ) : null}

      {searched && !items.length ? (
        <output className="block rounded-xl border border-dashed border-border bg-muted/40 p-6 text-center text-xs">
          <strong className="block text-sm font-semibold text-foreground">没有找到这件物品</strong>
          <span className="mt-1 block text-muted-foreground">
            请使用游戏内的简体中文名称，或缩短关键词。
          </span>
        </output>
      ) : null}

      {items.length > 1 ? (
        <section className="space-y-2" aria-label="选择物品">
          <header className="flex items-baseline justify-between text-xs">
            <h4 className="font-semibold text-foreground">找到 {items.length} 件物品</h4>
            <span className="text-muted-foreground">点击名称查看行情</span>
          </header>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => (
              <button
                type="button"
                aria-pressed={selected?.id === item.id}
                key={item.id}
                onClick={() => setSelection(item)}
                className={cn(
                  'flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition',
                  selected?.id === item.id
                    ? 'border-primary bg-secondary/75 font-semibold text-primary'
                    : 'border-border bg-card hover:bg-muted',
                )}
              >
                {item.icon ? (
                  <img
                    src={item.icon}
                    alt=""
                    width={28}
                    height={28}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={(event) => {
                      event.currentTarget.hidden = true;
                    }}
                    className="size-7 shrink-0 rounded object-contain"
                  />
                ) : null}
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                {selected?.id === item.id ? (
                  <small className="shrink-0 text-[11px] text-primary">已选</small>
                ) : null}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {loading ? (
        <output className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-block size-2 animate-pulse rounded-full bg-primary" aria-hidden="true" />
          正在查询 {scopeLabel} 的市场快照…
        </output>
      ) : null}

      {dataError ? (
        <p
          className="rounded-lg bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
          role="alert"
        >
          {dataError}{' '}
          <button
            type="button"
            onClick={() => setRefresh((value) => value + 1)}
            className="font-semibold underline"
          >
            重试行情
          </button>
        </p>
      ) : null}

      {selected && data ? (
        <MarketResults
          item={selected}
          data={data}
          scopeLabel={scopeLabel}
          onRefresh={() => setRefresh((value) => value + 1)}
        />
      ) : null}

      {!query && !selected ? (
        <div className="flex flex-col items-center gap-2.5 rounded-xl border border-dashed border-border bg-muted/35 px-4 py-8 text-center">
          <Search className="size-6 text-primary/70" aria-hidden="true" />
          <h4 className="text-sm font-semibold text-foreground">想查什么物品？</h4>
          <p className="text-xs text-muted-foreground">输入名称后，选择物品即可查看行情。</p>
          <div className="flex flex-wrap justify-center gap-1.5">
            {['火之碎晶', '冰之碎晶', '风之碎晶'].map((name) => (
              <Button
                type="button"
                variant="secondary"
                size="xs"
                key={name}
                onClick={() => {
                  setInput(name);
                  setQuery(name);
                  setSearchRetry((value) => value + 1);
                }}
              >
                {name}
              </Button>
            ))}
          </div>
          <a
            href="https://universalis.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline"
          >
            <span>数据来自 Universalis</span>
            <ArrowUpRight className="size-3" aria-hidden="true" />
          </a>
        </div>
      ) : null}
    </section>
  );
}
