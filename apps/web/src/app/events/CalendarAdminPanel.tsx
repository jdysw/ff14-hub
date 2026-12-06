/** 国服活动后台：通过独立管理员密码＋TOTP 认证签发的临时会话授权，不使用玩家设备令牌。 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { eventCalendarItemSchema, type EventCalendarItem } from '@ff14-hub/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useContentState } from '../admin/ContentLifecycle';
import { usePrivateDraft } from '../pwa/draft-registry';
import { chinaDateTime } from './public-calendar-utils';

function assertCalendarSaveResponse(response: Response): void {
  if (response.status === 409) throw new Error('版本冲突：这条活动已被修改，请刷新列表后重试');
  if (response.status === 401 || response.status === 403) throw new Error('管理员身份不再有效');
  if (!response.ok) throw new Error('服务器拒绝保存，请检查内容格式与必填字段');
}

type Mode = 'upsert' | 'hide' | 'restore';
interface EditRow {
  readonly id: string;
  readonly mode: Mode;
  readonly revision: number;
  readonly item: EventCalendarItem | null;
}
interface AdminList {
  readonly official: EventCalendarItem[];
  readonly edits: EditRow[];
}
interface AdminRecord {
  readonly id: string;
  readonly item: EventCalendarItem;
  readonly revision: number;
  readonly mode: Mode | 'official';
}
interface Draft {
  title: string;
  description: string;
  category: string;
  location: string;
  starts: string;
  ends: string;
  sourceUrl: string;
  allDay: boolean;
}

const EMPTY: Draft = {
  title: '',
  description: '',
  category: '人工维护',
  location: '',
  starts: '',
  ends: '',
  sourceUrl: '',
  allDay: false,
};
const CN_OFFSET_MS = 8 * 60 * 60_000;

function adminModeLabel(mode: Mode | 'official'): string {
  if (mode === 'hide') return '已隐藏';
  if (mode === 'upsert') return '人工维护';
  return '公开';
}

function successMessage(mode: Mode): string {
  if (mode === 'upsert') return '已保存到服务器，公开日历与订阅已同步生效';
  if (mode === 'hide') return '已隐藏；管理员可随时恢复';
  return '已恢复公开显示';
}

function chinaDatetimeInput(ms: number | null): string {
  return ms === null ? '' : new Date(ms + CN_OFFSET_MS).toISOString().slice(0, 16);
}

function inputFromEvent(event: EventCalendarItem): Draft {
  return {
    title: event.title,
    description: event.description,
    category: event.category,
    location: event.location,
    sourceUrl: event.sourceUrl ?? '',
    starts: chinaDatetimeInput(event.startsAt),
    ends: chinaDatetimeInput(event.endsAt),
    allDay: event.allDay,
  };
}

function parseChinaInput(value: string): number | null {
  if (!value) return null;
  const stamp = Date.parse(value + ':00+08:00');
  if (!Number.isFinite(stamp) || chinaDatetimeInput(stamp) !== value) {
    throw new Error('请使用有效的北京时间');
  }
  return stamp;
}

function parseDraft(draft: Draft) {
  const startsAt = parseChinaInput(draft.starts);
  const endsAt = parseChinaInput(draft.ends);
  if (startsAt !== null && endsAt !== null && endsAt <= startsAt) {
    throw new Error('结束时间必须晚于开始时间');
  }
  const item = {
    title: draft.title.trim(),
    description: draft.description.trim(),
    category: draft.category.trim(),
    location: draft.location.trim(),
    startsAt,
    endsAt,
    sourceUrl: draft.sourceUrl.trim() || null,
    allDay: draft.allDay,
  };
  const parsed = eventCalendarItemSchema.omit({ id: true, region: true }).safeParse(item);
  if (!parsed.success) {
    throw new Error('请检查标题、分类、说明长度和来源 URL，来源应是完整 HTTPS 地址');
  }
  return parsed.data;
}

function recordsFrom(list: AdminList): AdminRecord[] {
  const records = new Map<string, AdminRecord>(
    list.official.map((item) => [item.id, { id: item.id, item, revision: 0, mode: 'official' as const }]),
  );
  for (const change of list.edits) {
    const original = records.get(change.id);
    const item = change.item ?? original?.item;
    if (item) {
      records.set(change.id, {
        id: change.id,
        item,
        revision: change.revision,
        mode: change.mode,
      });
    }
  }
  return [...records.values()].sort((a, b) => {
    const aEnd = a.item.endsAt ?? 0;
    const bEnd = b.item.endsAt ?? 0;
    return bEnd - aEnd || a.item.title.localeCompare(b.item.title);
  });
}

export function CalendarAdminPanel({
  getToken,
  onClose,
  onSaved,
}: {
  readonly getToken: () => string | null;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}) {
  const [records, setRecords] = useState<AdminRecord[]>([]);
  const content = useContentState();
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [search, setSearch] = useState('');
  const [showHistory, setShowHistory] = useState(false);

  const fetchList = useCallback(
    async (signal?: AbortSignal) => {
      const token = getToken();
      if (!token) throw new Error('管理员会话已过期，请返回管理后台重新登录');
      const response = await fetch('/api/v1/admin/calendar/items', {
        headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        method: 'GET',
        cache: 'no-store',
        credentials: 'omit',
        ...(signal ? { signal } : {}),
      });
      if (response.status === 401 || response.status === 403) {
        throw new Error('管理员会话已失效，请使用账号密码和 TOTP 重新登录');
      }
      if (!response.ok) throw new Error('管理员活动列表暂时不可用');
      const data = (await response.json()) as AdminList;
      if (!Array.isArray(data.official) || !Array.isArray(data.edits)) {
        throw new Error('后台数据格式异常');
      }
      if (!signal?.aborted) setRecords(recordsFrom(data));
    },
    [getToken],
  );

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => fetchList(controller.signal))
      .catch((e) => {
        if (!controller.signal.aborted) setMessage(e instanceof Error ? e.message : '读取失败');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [fetchList]);

  const selected = records.find((row) => row.id === selectedId);
  usePrivateDraft(
    saving ||
      JSON.stringify(draft) !== JSON.stringify(selected ? inputFromEvent(selected.item) : EMPTY),
  );
  const [now] = useState(Date.now);
  const visible = useMemo(
    () =>
      records.filter(
        (row) =>
          !content.excluded('calendar', row.id) &&
          (showHistory ||
            row.item.endsAt === null ||
            row.item.endsAt >= now ||
            row.mode === 'hide') &&
          (row.item.title + ' ' + row.item.category)
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
      ),
    [records, search, showHistory, now, content],
  );

  function select(row: AdminRecord) {
    setSelectedId(row.id);
    setDraft(inputFromEvent(row.item));
    setMessage('');
  }

  function createNew() {
    setSelectedId(null);
    setDraft({ ...EMPTY });
    setMessage('');
  }

  async function submit(method: 'upsert' | 'hide' | 'restore') {
    const token = getToken();
    if (!token) {
      setMessage('管理员会话已失效，请返回管理后台重新登录');
      return;
    }
    let url = '/api/v1/admin/calendar/items';
    let httpMethod = 'POST';
    const revision = selected?.revision ?? 0;
    let body: unknown = { expectedRevision: revision };
    try {
      if (method === 'upsert') {
        body = { expectedRevision: revision, item: parseDraft(draft) };
        if (selectedId !== null) {
          url += '/' + encodeURIComponent(selectedId);
          httpMethod = 'PUT';
        }
      } else {
        if (selectedId === null) throw new Error('请先选择要操作的活动');
        if (
          method === 'hide' &&
          !window.confirm('确定要从公开日历和 ICS 订阅中隐藏该活动吗？')
        ) {
          return;
        }
        url += '/' + encodeURIComponent(selectedId) + '/' + method;
      }
      setSaving(true);
      setMessage('');
      const response = await fetch(url, {
        method: httpMethod,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assertCalendarSaveResponse(response);
      await fetchList();
      const saved = (await response.json()) as { id: string };
      setSelectedId(saved.id);
      const msg = successMessage(method);
      setMessage(msg);
      toast.success(msg);
      onSaved();
    } catch (error) {
      const msg = error instanceof Error ? error.message : '保存失败';
      setMessage(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  const patch = (field: keyof Draft, value: string | boolean) =>
    setDraft((old) => ({ ...old, [field]: value }));

  async function refreshOfficial() {
    const token = getToken();
    if (!token) {
      setMessage('管理员会话已失效，请重新登录');
      return;
    }
    setSaving(true);
    setMessage('正在同步官方公告…');
    try {
      const response = await fetch('/api/v1/admin/calendar/refresh', {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + token },
      });
      if (response.status === 429) throw new Error('手动同步每 5 分钟最多一次，请稍后再试');
      if (response.status === 401 || response.status === 403) {
        throw new Error('管理员会话已失效，请重新登录');
      }
      if (!response.ok) throw new Error('官方同步失败，已保留原有活动数据，请稍后重试');
      await fetchList();
      onSaved();
      const msg = '官方公告已同步，人工编辑内容已保留';
      setMessage(msg);
      toast.success(msg);
    } catch (error) {
      const msg = error instanceof Error ? error.message : '同步失败';
      setMessage(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4 text-xs" aria-label="国服活动内容管理">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Button type="button" variant="ghost" size="xs" onClick={onClose} className="-ml-2">
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>返回管理概览</span>
          </Button>
          <h2 className="text-base font-bold text-foreground">活动内容管理</h2>
          <p className="text-muted-foreground">
            官方公告每 6 小时自动同步；手动同步不会覆盖你的修改。
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => void refreshOfficial()}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>同步官方公告</span>
          </Button>
          <Button type="button" size="sm" onClick={createNew}>
            <Plus className="size-3.5" aria-hidden="true" />
            <span>新建活动</span>
          </Button>
        </div>
      </header>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
        <Card className="gap-3 py-4 shadow-none" aria-label="可编辑活动">
          <CardContent className="space-y-3 px-4">
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索活动名称／类别"
              aria-label="搜索可编辑活动"
              className="h-8 text-xs"
            />
            <label className="flex items-center gap-2 text-muted-foreground">
              <input
                type="checkbox"
                checked={showHistory}
                onChange={(e) => setShowHistory(e.target.checked)}
                className="accent-[var(--primary)]"
              />
              <span>包含历史已结束活动</span>
            </label>
            {loading ? (
              <output className="block text-muted-foreground">正在读取后台活动…</output>
            ) : (
              <p className="text-muted-foreground tabular-nums">
                共 {visible.length} 项 · 已隐藏的活动也可从此恢复
              </p>
            )}
            <ul className="max-h-[480px] space-y-1.5 overflow-y-auto pr-1">
              {visible.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    aria-current={selectedId === row.id ? 'true' : undefined}
                    onClick={() => select(row)}
                    className={cn(
                      'w-full space-y-1 rounded-lg border p-2.5 text-left transition',
                      selectedId === row.id
                        ? 'border-primary bg-secondary/75 text-foreground'
                        : 'border-border bg-card hover:bg-muted/60',
                    )}
                  >
                    <strong className="block text-xs font-semibold text-foreground">
                      {row.item.title}
                    </strong>
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-muted-foreground">
                      <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                        {adminModeLabel(row.mode)} · {row.item.category}
                      </Badge>
                      <small className="tabular-nums">
                        {row.item.endsAt === null ? '时间待核实' : chinaDateTime(row.item.endsAt)}
                      </small>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card className="py-4 shadow-none">
          <CardContent className="px-5">
            <form
              className="space-y-3"
              aria-label="结构化活动编辑表单"
              onSubmit={(event) => {
                event.preventDefault();
                void submit('upsert');
              }}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-bold text-foreground">
                  {selected ? '编辑活动' : '新建活动'}
                </h3>
                {selected && (
                  <p className="text-muted-foreground tabular-nums">
                    版本 {selected.revision} · {selected.mode === 'hide' ? '当前已隐藏' : '公开显示'}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-muted-foreground">
                  <span>活动名称</span>
                  <Input
                    required
                    maxLength={120}
                    value={draft.title}
                    onChange={(e) => patch('title', e.target.value)}
                    placeholder="例如：守护天节"
                    className="h-8 text-xs"
                  />
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>分类</span>
                  <Input
                    required
                    maxLength={32}
                    list="calendar-admin-categories"
                    value={draft.category}
                    onChange={(e) => patch('category', e.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
                <datalist id="calendar-admin-categories">
                  {[
                    '季节活动',
                    '限时联动',
                    '莫古莫古大收集',
                    '版本更新',
                    '直播与线下',
                    '月卡与商城',
                    '人工维护',
                  ].map((x) => (
                    <option value={x} key={x} />
                  ))}
                </datalist>

                <label className="grid gap-1 text-muted-foreground">
                  <span>开始时间（北京时间）</span>
                  <Input
                    type="datetime-local"
                    value={draft.starts}
                    onChange={(e) => patch('starts', e.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>结束时间（北京时间）</span>
                  <Input
                    type="datetime-local"
                    value={draft.ends}
                    onChange={(e) => patch('ends', e.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
              </div>

              <p className="text-[11px] text-muted-foreground">
                时间可分别留空；有完整起止时间才进入日历和 ICS。结束条件可填写在简介中。
              </p>

              <label className="grid gap-1 text-muted-foreground">
                <span>简介</span>
                <textarea
                  rows={3}
                  maxLength={600}
                  value={draft.description}
                  onChange={(e) => patch('description', e.target.value)}
                  placeholder="活动奖励、参与方式、注意事项"
                  className="w-full rounded-md border border-input bg-card px-3 py-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
              </label>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-muted-foreground">
                  <span>地点（可选）</span>
                  <Input
                    maxLength={120}
                    value={draft.location}
                    onChange={(e) => patch('location', e.target.value)}
                    placeholder="游戏内地点或活动入口"
                    className="h-8 text-xs"
                  />
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>原始公告链接（HTTPS，可选）</span>
                  <Input
                    type="url"
                    value={draft.sourceUrl}
                    onChange={(e) => patch('sourceUrl', e.target.value)}
                    placeholder="https://..."
                    className="h-8 text-xs"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {selected && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={saving}
                    onClick={() => {
                      setSaving(true);
                      void content
                        .change('calendar', selected.id, 'trash')
                        .then(() => {
                          createNew();
                          onSaved();
                          setMessage('活动已移入回收站，可恢复；官方同步不会重新收录');
                        })
                        .catch((error: unknown) =>
                          setMessage(error instanceof Error ? error.message : '删除失败'),
                        )
                        .finally(() => setSaving(false));
                    }}
                  >
                    删除活动
                  </Button>
                )}
                <Button type="submit" size="sm" disabled={saving}>
                  {saving ? '保存中…' : '保存到后端'}
                </Button>
                {selected && selected.mode !== 'hide' && (
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    disabled={saving}
                    onClick={() => void submit('hide')}
                  >
                    隐藏活动
                  </Button>
                )}
                {selected &&
                  (selected.mode === 'hide' ||
                    (selected.mode === 'upsert' && !selected.id.startsWith('manual:'))) && (
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      disabled={saving}
                      onClick={() => void submit('restore')}
                    >
                      {selected.mode === 'hide' ? '恢复显示' : '恢复官方原文'}
                    </Button>
                  )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setDraft(selected ? inputFromEvent(selected.item) : { ...EMPTY })}
                >
                  撤销表单修改
                </Button>
              </div>

              {message && (
                <output className="block rounded-lg border border-border bg-secondary/50 px-3 py-2 text-foreground">
                  {message}
                </output>
              )}
            </form>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
