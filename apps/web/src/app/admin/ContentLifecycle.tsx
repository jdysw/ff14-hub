import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { calendarAdminSession } from '../events/calendar-admin-session';

export interface ContentState {
  domain: 'navigation' | 'calendar';
  contentId: string;
  state: 'active' | 'trash' | 'deleted';
  title: string;
  revision: number;
  updatedAt: number;
}

export async function adminRequest(
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<unknown> {
  const token = calendarAdminSession.get();
  if (!token) throw new Error('管理员会话已失效');
  const response = await fetch('/api/v1/admin/' + path, {
    method,
    credentials: 'omit',
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    const messages: Record<number, string> = {
      409: '内容已更新，请重新读取后重试',
      401: '管理员会话已失效',
    };
    throw new Error(messages[response.status] ?? '操作失败，请重试');
  }
  return response.json();
}

export function useContentState() {
  const [records, setRecords] = useState<ContentState[]>([]);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      const result = (await adminRequest('content-state')) as { records: ContentState[] };
      setRecords(result.records);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '读取失败');
    }
  }, []);

  useEffect(() => {
    const refresh = () => {
      void reload();
    };
    void Promise.resolve().then(refresh);
    window.addEventListener('ff14hub:content-state', refresh);
    return () => window.removeEventListener('ff14hub:content-state', refresh);
  }, [reload]);

  const change = async (
    domain: ContentState['domain'],
    id: string,
    state: ContentState['state'],
  ) => {
    const old = records.find((record) => record.domain === domain && record.contentId === id);
    const updated = (await adminRequest('content-state', 'PUT', {
      domain,
      contentId: id,
      state,
      expectedRevision: old?.revision ?? 0,
    })) as ContentState;
    setRecords((current) => [
      ...current.filter((row) => row.domain !== domain || row.contentId !== id),
      updated,
    ]);
    window.dispatchEvent(new Event('ff14hub:content-state'));
    window.dispatchEvent(new Event('ff14hub:directory-changed'));
    window.dispatchEvent(new Event('ff14hub:admin-calendar-changed'));
  };

  return {
    records,
    error,
    reload,
    change,
    excluded: (domain: ContentState['domain'], id: string) =>
      records.some((row) => row.domain === domain && row.contentId === id && row.state !== 'active'),
  };
}

function AuditList() {
  const [rows, setRows] = useState<
    {
      domain: string;
      content_id: string;
      state: string;
      title: string;
      updated_at: number;
      revision: number;
    }[]
  >([]);
  const [error, setError] = useState('');

  return (
    <details className="rounded-lg border border-border bg-muted/35 p-3.5 text-xs">
      <summary
        className="cursor-pointer font-semibold text-foreground select-none"
        onClick={() => {
          void adminRequest('content-audit')
            .then((value) => setRows((value as { records: typeof rows }).records))
            .catch(() => setError('操作记录读取失败'));
        }}
      >
        最近操作记录
      </summary>
      {error && (
        <p role="alert" className="mt-2 text-[var(--status-danger-fg)]">
          {error}
        </p>
      )}
      <ul className="mt-2 divide-y divide-border/70">
        {rows.map((row) => (
          <li key={row.domain + ':' + row.content_id + ':' + row.revision} className="py-1.5 tabular-nums">
            {row.title} · {{ active: '恢复', trash: '移入回收站', deleted: '彻底删除' }[row.state]} ·
            版本 {row.revision} · {new Date(row.updated_at).toLocaleString('zh-CN')}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function RecyclePanel() {
  const content = useContentState();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const act = async (record: ContentState, state: 'active' | 'deleted') => {
    if (
      state === 'deleted' &&
      !window.confirm(
        `彻底删除“${record.title}”？之后不能从回收站恢复；来源屏蔽标记和操作记录会保留。`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await content.change(record.domain, record.contentId, state);
      setMessage(
        state === 'active'
          ? '已恢复，原来的隐藏状态保持不变'
          : '已彻底删除，并保留防止来源重新收录的标记',
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '操作失败');
    } finally {
      setBusy(false);
    }
  };

  const trashed = content.records.filter((row) => row.state === 'trash');

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-foreground">回收站与操作记录</h3>
          <p className="text-xs text-muted-foreground">
            删除会进入回收站；彻底删除后保留来源屏蔽标记，自动同步不会重新带回。
          </p>
        </div>
        <Button type="button" variant="outline" size="xs" onClick={() => void content.reload()}>
          <RefreshCw className="size-3" aria-hidden="true" />
          <span>重新读取</span>
        </Button>
      </div>

      {content.error && (
        <p role="alert" className="text-xs text-[var(--status-danger-fg)]">
          {content.error}
        </p>
      )}
      {message && (
        <output className="block rounded-lg bg-[var(--status-ok-bg)] px-3 py-2 text-xs text-[var(--status-ok-fg)]">
          {message}
        </output>
      )}

      {trashed.length ? (
        <ul className="space-y-2">
          {trashed.map((row) => (
            <li
              key={row.domain + row.contentId}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
            >
              <div>
                <strong className="block text-sm font-semibold text-foreground">{row.title}</strong>
                <small className="text-xs text-muted-foreground tabular-nums">
                  {row.domain === 'navigation' ? '网站' : '活动'} ·{' '}
                  {new Date(row.updatedAt).toLocaleString('zh-CN')}
                </small>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={busy}
                  onClick={() => void act(row, 'active')}
                >
                  恢复
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  size="xs"
                  disabled={busy}
                  onClick={() => void act(row, 'deleted')}
                >
                  彻底删除
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-border p-4 text-xs text-muted-foreground">
          回收站为空。
        </p>
      )}

      <AuditList />
    </section>
  );
}
