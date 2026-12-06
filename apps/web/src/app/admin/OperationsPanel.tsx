import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { adminRequest } from './ContentLifecycle';

interface Operations {
  counts: { websites: number; websiteEdits: number; eventEdits: number; trash: number };
  calendar: { count: number; checkedAt: number; stale: boolean } | null;
  records: {
    started_at: number;
    finished_at: number | null;
    status: string;
    item_count: number;
  }[];
}

function calendarSnapshotDescription({ data }: Readonly<{ data: Operations }>) {
  if (data.calendar) {
    return `${data.calendar.count} 条 · 最近同步 ${new Date(data.calendar.checkedAt).toLocaleString('zh-CN')} · ${
      data.calendar.stale ? '需要更新' : '快照有效'
    }`;
  }
  return '尚无已保存快照';
}

export function OperationsPanel() {
  const [data, setData] = useState<Operations | null>(null);
  const [error, setError] = useState('');

  const load = () => {
    void adminRequest('operations')
      .then((value) => {
        setData(value as Operations);
        setError('');
      })
      .catch(() => setError('运行状态读取失败，请重试'));
  };

  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);

  return (
    <Card className="gap-3 py-4 shadow-none">
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-5 pb-0">
        <h3 className="text-sm font-bold text-foreground">内容与同步状态</h3>
        <Button type="button" variant="outline" size="xs" onClick={load}>
          <RefreshCw className="size-3" aria-hidden="true" />
          <span>更新状态</span>
        </Button>
      </CardHeader>
      <CardContent className="space-y-2.5 px-5 text-xs text-muted-foreground">
        {error && (
          <p role="alert" className="text-[var(--status-danger-fg)]">
            {error}
          </p>
        )}
        {data && (
          <>
            <p className="font-medium text-foreground tabular-nums">
              目录基础条目 {data.counts.websites} · 网站人工维护 {data.counts.websiteEdits} ·
              活动人工维护 {data.counts.eventEdits} · 回收站 {data.counts.trash}
            </p>
            <p className="tabular-nums">官方活动：{calendarSnapshotDescription({ data })}</p>
            <p>
              官方活动按已有请求驱动机制更新；可在国服活动中手动同步。来源解析器和程序依赖仍通过代码发布。
            </p>
            <div className="space-y-1 pt-1">
              <h4 className="font-semibold text-foreground">最近手动同步</h4>
              <ul className="divide-y divide-border/70 rounded-lg border border-border bg-muted/35 px-3">
                {data.records.map((row) => (
                  <li key={row.started_at} className="py-1.5 tabular-nums">
                    {new Date(row.started_at).toLocaleString('zh-CN')} ·{' '}
                    {{ success: '成功', failed: '失败，已保留旧数据', running: '进行中' }[
                      row.status
                    ] ?? row.status}{' '}
                    · {row.item_count} 条
                  </li>
                ))}
              </ul>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
