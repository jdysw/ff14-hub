import { useState } from 'react';
import { ArrowUpRight, Coins, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export function MarketHome({
  onOpenDetail,
}: Readonly<{ onOpenDetail: (query?: string) => void }>) {
  const [query, setQuery] = useState('');

  return (
    <Card
      role="region"
      className="market-home gap-3 py-4"
      aria-label="市场行情"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-5 pb-0">
        <div className="flex items-center gap-2.5">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--mod-market-bg)] text-[var(--mod-market-fg)]"
            aria-hidden="true"
          >
            <Coins className="size-4" />
          </span>
          <h2 className="font-serif text-[21px] leading-tight font-bold text-foreground">
            市场行情
          </h2>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => onOpenDetail()}
          className="text-primary"
        >
          <span>打开市场</span>
          <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </Button>
      </CardHeader>

      <CardContent className="grid grid-cols-1 gap-3 px-5 group-data-[wide=true]/slot:grid-cols-[minmax(180px,0.55fr)_minmax(0,1fr)] group-data-[wide=true]/slot:items-center group-data-[wide=true]/slot:gap-x-7">
        <p className="text-xs text-muted-foreground group-data-[wide=true]/slot:col-start-1 group-data-[wide=true]/slot:row-start-1">
          查物价，也看成交。
        </p>

        <form
          role="search"
          aria-label="市场物品查询"
          onSubmit={(event) => {
            event.preventDefault();
            onOpenDetail(query.trim());
          }}
          className="flex items-center gap-2 group-data-[wide=true]/slot:col-start-2 group-data-[wide=true]/slot:row-start-1"
        >
          <label className="visually-hidden" htmlFor="market-home-query">
            物品名称
          </label>
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id="market-home-query"
              value={query}
              maxLength={80}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="输入简体中文物品名"
              autoComplete="off"
              className="pl-8"
            />
          </div>
          <Button type="submit" size="sm">
            查价
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 text-xs group-data-[wide=true]/slot:col-start-2 group-data-[wide=true]/slot:row-start-2">
          <span className="text-muted-foreground">快捷查询</span>
          {['火之碎晶', '冰之碎晶', '风之碎晶'].map((name) => (
            <Button
              type="button"
              key={name}
              variant="secondary"
              size="xs"
              onClick={() => onOpenDetail(name)}
              className="rounded-full border border-border/60 text-primary hover:border-primary/40"
            >
              {name}
            </Button>
          ))}
        </div>

        <footer className="text-[11px] text-muted-foreground group-data-[wide=true]/slot:col-start-1 group-data-[wide=true]/slot:row-start-2">
          Universalis <span className="opacity-80">单服查价 · 跨服比价</span>
        </footer>
      </CardContent>
    </Card>
  );
}
