import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  DEFAULT_CATEGORIES,
  directoryAdminResponseSchema,
  directoryItemSchema,
  directoryRecordSchema,
  matchesDirectorySearch,
  splitDirectoryCategory,
  type DirectoryItem,
  type DirectoryRecord,
} from '@ff14-hub/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { forEachSequential } from '../../../../../packages/shared/src/sequential-tasks.mjs';
import { calendarAdminSession } from '../events/calendar-admin-session';
import { usePrivateDraft } from '../pwa/draft-registry';
import { useContentState } from './ContentLifecycle';
import { useSiteSettings } from './site-settings';

const blank = (): DirectoryItem => ({
  title: '',
  url: 'https://',
  description: '',
  category: '入门与资料 / 综合工具',
  tags: [],
  aliases: [],
  icon: '🔗',
  openMode: 'new_tab',
  region: 'cn',
  sortOrder: 100,
});
const REGION = { cn: '国服', global: '国际服', both: '通用' };
const BASE = '/api/v1/admin/navigation/items';

async function request(path: string, method = 'GET', body?: unknown): Promise<unknown> {
  const token = calendarAdminSession.get();
  if (!token) throw new Error('管理员会话已结束，请重新登录');
  const response = await fetch(path, {
    method,
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const result: unknown = await response.json();
  if (!response.ok) {
    if (response.status === 401) calendarAdminSession.clear();
    const parsed = typeof result === 'object' && result !== null && 'error' in result ? result.error : null;
    const message =
      typeof parsed === 'object' &&
      parsed !== null &&
      'message' in parsed &&
      typeof parsed.message === 'string'
        ? parsed.message
        : '保存失败，请重试';
    throw new Error(message);
  }
  return result;
}

export function SiteDirectoryPanel() {
  const content = useContentState();
  const [selected, setSelected] = useState<string[]>([]);
  const taxonomy = useSiteSettings().presentation?.categories ?? DEFAULT_CATEGORIES;
  const [bulkCategory, setBulkCategory] = useState('');
  const [tagFrom, setTagFrom] = useState('');
  const [tagTo, setTagTo] = useState('');
  const [records, setRecords] = useState<DirectoryRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<{
    id: string | null;
    revision: number;
    item: DirectoryItem;
  } | null>(null);
  usePrivateDraft(draft !== null || busy);
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [tagsText, setTagsText] = useState('');
  const [aliasesText, setAliasesText] = useState('');
  const alertRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);

  const load = useCallback(async () => {
    const result = directoryAdminResponseSchema.parse(await request(BASE));
    setRecords(result.records);
    setLoaded(true);
  }, []);

  useEffect(() => {
    let alive = true;
    void request(BASE)
      .then((value) => {
        if (alive) {
          setRecords(directoryAdminResponseSchema.parse(value).records);
          setLoaded(true);
        }
      })
      .catch((cause: unknown) => {
        if (alive) setError(cause instanceof Error ? cause.message : '加载网站失败');
      });
    return () => {
      alive = false;
    };
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : '操作失败，草稿仍保留';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const accepted = (record: DirectoryRecord) => {
    setRecords((current) =>
      [...current.filter((old) => old.entry.id !== record.entry.id), record].sort(
        (a, b) => a.entry.sortOrder - b.entry.sortOrder || a.entry.id.localeCompare(b.entry.id),
      ),
    );
    window.dispatchEvent(new Event('ff14hub:directory-changed'));
  };

  const saveItem = async (record: DirectoryRecord, item: DirectoryItem) => {
    accepted(
      directoryRecordSchema.parse(
        await request(`${BASE}/${encodeURIComponent(record.entry.id)}`, 'PUT', {
          expectedRevision: record.revision,
          item,
        }),
      ),
    );
  };

  const toggle = (record: DirectoryRecord, hide: boolean) =>
    run(async () => {
      accepted(
        directoryRecordSchema.parse(
          await request(
            `${BASE}/${encodeURIComponent(record.entry.id)}/${hide ? 'hide' : 'restore'}`,
            'POST',
            { expectedRevision: record.revision },
          ),
        ),
      );
      setConfirm(null);
      setNotice(
        hide ? '网站已下架并保存到服务器；已有个人收藏仍保留。' : '网站已恢复并保存到服务器。',
      );
    });

  const filtered = records.filter(
    (record) =>
      !content.excluded('navigation', record.entry.id) &&
      (status === 'all' || record.hidden === (status === 'hidden')) &&
      matchesDirectorySearch(record.entry, search),
  );
  const update = <K extends keyof DirectoryItem>(key: K, value: DirectoryItem[K]) =>
    setDraft((current) => (current ? { ...current, item: { ...current.item, [key]: value } } : null));

  const pageCount = Math.max(1, Math.ceil(filtered.length / 25));
  const clampedPage = Math.min(page, pageCount - 1);

  return (
    <section className="space-y-4 text-xs" aria-label="网站目录管理">
      <header>
        <h3 className="text-base font-bold text-foreground">网站目录管理</h3>
        <p className="text-muted-foreground">
          管理全站推荐网站。保存直接同步到服务器；玩家自己的导航和收藏保存在各自浏览器。
        </p>
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="destructive"
          size="xs"
          disabled={busy || !selected.length}
          onClick={() =>
            void run(async () => {
              let done = 0;
              try {
                await forEachSequential(selected, async (id) => {
                  await content.change('navigation', id, 'trash');
                  done++;
                });
              } finally {
                setSelected([]);
                setNotice(`已删除 ${done} 个网站到回收站`);
              }
            })
          }
        >
          批量删除（{selected.length}）
        </Button>

        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={busy || !selected.length}
          onClick={() =>
            void run(async () => {
              await forEachSequential(
                records.filter((row) => selected.includes(row.entry.id)),
                async (record) => {
                  accepted(
                    directoryRecordSchema.parse(
                      await request(`${BASE}/${encodeURIComponent(record.entry.id)}/hide`, 'POST', {
                        expectedRevision: record.revision,
                      }),
                    ),
                  );
                },
              );
              setSelected([]);
              setNotice('所选网站已下架');
            })
          }
        >
          批量下架
        </Button>

        <Button
          type="button"
          size="xs"
          disabled={busy || draft !== null || !loaded}
          onClick={() => {
            setDraft({ id: null, revision: 0, item: blank() });
            setTagsText('');
            setAliasesText('');
            setError(null);
            setNotice(null);
          }}
        >
          新增网站
        </Button>

        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await load();
              setNotice(
                draft
                  ? '已重新读取列表；草稿已保留。请取消编辑后打开最新版本再保存。'
                  : '网站列表已更新。',
              );
            })
          }
        >
          重新读取列表
        </Button>

        <span className="ml-auto text-muted-foreground tabular-nums">
          {records.filter((record) => !record.hidden).length} 个展示中 ·{' '}
          {records.filter((record) => record.hidden).length} 个已下架
        </span>
      </div>

      {error ? (
        <p
          ref={alertRef}
          tabIndex={-1}
          role="alert"
          className="rounded-lg border border-destructive/30 bg-[var(--status-danger-bg)] px-3 py-2 text-[var(--status-danger-fg)]"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <output className="block rounded-lg border border-primary/25 bg-[var(--status-ok-bg)] px-3 py-2 text-[var(--status-ok-fg)]">
          {notice}
        </output>
      ) : null}
      {content.error && (
        <p role="alert" className="text-[var(--status-danger-fg)]">
          {content.error}
        </p>
      )}

      <details className="rounded-xl border border-border bg-muted/35 p-3.5">
        <summary className="cursor-pointer font-semibold text-foreground select-none">
          批量分类、标签与导出
        </summary>
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setSelected(filtered.map((row) => row.entry.id))}
            >
              选择当前筛选结果
            </Button>
            <Button type="button" variant="ghost" size="xs" onClick={() => setSelected([])}>
              取消选择
            </Button>
            <label className="grid gap-1 text-muted-foreground">
              <span>迁移到分类</span>
              <NativeSelect
                size="sm"
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
              >
                <option value="">选择分类…</option>
                {taxonomy
                  .flatMap((group) => [group.name, ...group.children.map((sub) => group.name + ' / ' + sub)])
                  .map((group) => (
                    <option key={group}>{group}</option>
                  ))}
              </NativeSelect>
            </label>
            <Button
              type="button"
              size="xs"
              disabled={busy || !selected.length || !bulkCategory}
              onClick={() =>
                void run(async () => {
                  let count = 0;
                  try {
                    await forEachSequential(
                      records.filter((row) => selected.includes(row.entry.id)),
                      async (record) => {
                        await saveItem(record, {
                          ...directoryItemSchema.strip().parse(record.entry),
                          category: bulkCategory,
                        });
                        count++;
                      },
                    );
                  } finally {
                    setSelected([]);
                    setNotice(`已迁移 ${count} 个网站；失败项可重新筛选处理`);
                  }
                })
              }
            >
              迁移所选网站
            </Button>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-muted-foreground">
              <span>原标签</span>
              <Input value={tagFrom} onChange={(e) => setTagFrom(e.target.value)} className="h-8 text-xs" />
            </label>
            <label className="grid gap-1 text-muted-foreground">
              <span>替换为（留空则移除）</span>
              <Input value={tagTo} onChange={(e) => setTagTo(e.target.value)} className="h-8 text-xs" />
            </label>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={busy || !tagFrom.trim()}
              onClick={() =>
                void run(async () => {
                  let count = 0;
                  await forEachSequential(
                    filtered.filter((row) => row.entry.tags.includes(tagFrom.trim())),
                    async (record) => {
                      await saveItem(record, {
                        ...directoryItemSchema.strip().parse(record.entry),
                        tags: [
                          ...new Set(
                            record.entry.tags
                              .filter((tag) => tag !== tagFrom.trim())
                              .concat(tagTo.trim() ? [tagTo.trim()] : []),
                          ),
                        ],
                      });
                      count++;
                    },
                  );
                  setNotice(`已更新 ${count} 个网站的标签`);
                })
              }
            >
              替换当前筛选结果中的标签
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                const url = URL.createObjectURL(
                  new Blob([JSON.stringify(records.map((row) => row.entry), null, 2)], {
                    type: 'application/json',
                  }),
                );
                const a = document.createElement('a');
                a.href = url;
                a.download = 'navigation-directory.json';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              导出目录 JSON
            </Button>

            <label className="flex flex-wrap items-center gap-2 text-muted-foreground">
              <span>导入目录 JSON（逐条校验，失败时保留已成功条目）</span>
              <input
                type="file"
                accept="application/json,.json"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  void run(async () => {
                    if (file.size > 2000000) throw new Error('文件不能超过 2 MB');
                    const raw: unknown = JSON.parse(await file.text());
                    if (!Array.isArray(raw) || raw.length > 500) {
                      throw new Error('每次最多导入 500 个网站');
                    }
                    const items = raw.map((item) => directoryItemSchema.strip().parse(item));
                    let count = 0;
                    try {
                      await forEachSequential(items, async (item) => {
                        const old = records.find((row) => row.entry.url === item.url);
                        if (old) await saveItem(old, item);
                        else {
                          accepted(
                            directoryRecordSchema.parse(
                              await request(BASE, 'POST', { expectedRevision: 0, item }),
                            ),
                          );
                        }
                        count++;
                      });
                    } finally {
                      setNotice(`已导入 ${count} 个网站`);
                    }
                  });
                }}
                className="text-xs file:mr-2 file:rounded file:border file:border-border file:bg-card file:px-2 file:py-1"
              />
            </label>
          </div>
        </div>
      </details>

      {!loaded && !error ? (
        <output className="block text-muted-foreground">正在读取网站目录…</output>
      ) : null}

      {draft ? (
        <Card className="border-primary/35 py-4 shadow-none">
          <CardContent className="px-4">
            <form
              className="space-y-3"
              aria-label={draft.id ? '编辑网站' : '新增网站'}
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  const split = (text: string) => [
                    ...new Set(
                      text
                        .split(/[,，]/)
                        .map((value) => value.trim())
                        .filter(Boolean),
                    ),
                  ];
                  const parsed = directoryItemSchema.safeParse({
                    ...draft.item,
                    tags: split(tagsText),
                    aliases: split(aliasesText),
                  });
                  if (!parsed.success) {
                    throw new Error(
                      parsed.error.issues
                        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
                        .join('；'),
                    );
                  }
                  const result = directoryRecordSchema.parse(
                    await request(
                      draft.id ? `${BASE}/${encodeURIComponent(draft.id)}` : BASE,
                      draft.id ? 'PUT' : 'POST',
                      { expectedRevision: draft.revision, item: parsed.data },
                    ),
                  );
                  accepted(result);
                  setDraft(null);
                  setNotice('网站已保存到服务器，公开目录已同步。');
                  toast.success('网站已保存');
                });
              }}
            >
              <h4 className="text-sm font-bold text-foreground">
                {draft.id ? '编辑网站' : '新增网站'}
              </h4>
              <fieldset disabled={busy} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="grid gap-1 text-muted-foreground">
                  <span>网站名称</span>
                  <Input
                    required
                    maxLength={80}
                    value={draft.item.title}
                    onChange={(event) => update('title', event.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>HTTPS 地址</span>
                  <Input
                    required
                    type="url"
                    maxLength={2048}
                    value={draft.item.url}
                    onChange={(event) => update('url', event.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>主分类</span>
                  <NativeSelect
                    size="sm"
                    value={splitDirectoryCategory(draft.item.category).main}
                    onChange={(event) => update('category', event.target.value)}
                  >
                    {[
                      ...new Set([
                        ...taxonomy.map((group) => group.name),
                        splitDirectoryCategory(draft.item.category).main,
                      ]),
                    ].map((group) => (
                      <option key={group}>{group}</option>
                    ))}
                  </NativeSelect>
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>子分类</span>
                  <NativeSelect
                    size="sm"
                    value={splitDirectoryCategory(draft.item.category).sub}
                    onChange={(event) =>
                      update(
                        'category',
                        splitDirectoryCategory(draft.item.category).main +
                          (event.target.value ? ' / ' + event.target.value : ''),
                      )
                    }
                  >
                    <option value="">全部／综合</option>
                    {[
                      ...new Set([
                        ...(taxonomy.find(
                          (group) => group.name === splitDirectoryCategory(draft.item.category).main,
                        )?.children ?? []),
                        splitDirectoryCategory(draft.item.category).sub,
                      ].filter(Boolean)),
                    ].map((sub) => (
                      <option key={sub}>{sub}</option>
                    ))}
                  </NativeSelect>
                </label>
                <datalist id="directory-categories">
                  {[...new Set(records.map((record) => record.entry.category))].map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
                <label className="grid gap-1 text-muted-foreground">
                  <span>适用区服</span>
                  <NativeSelect
                    size="sm"
                    value={draft.item.region}
                    onChange={(event) =>
                      update('region', event.target.value as DirectoryItem['region'])
                    }
                  >
                    <option value="cn">国服</option>
                    <option value="global">国际服</option>
                    <option value="both">通用</option>
                  </NativeSelect>
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>排序（小的在前）</span>
                  <Input
                    type="number"
                    required
                    value={draft.item.sortOrder}
                    onChange={(event) => update('sortOrder', Number(event.target.value))}
                    className="h-8 text-xs"
                  />
                </label>
                <label className="grid gap-1 text-muted-foreground sm:col-span-2">
                  <span>简介</span>
                  <textarea
                    maxLength={500}
                    rows={2}
                    value={draft.item.description}
                    onChange={(event) => update('description', event.target.value)}
                    className="w-full rounded-md border border-input bg-card px-3 py-1.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  />
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>标签（逗号分隔）</span>
                  <Input
                    value={tagsText}
                    onChange={(event) => setTagsText(event.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>搜索别名（逗号分隔）</span>
                  <Input
                    value={aliasesText}
                    onChange={(event) => setAliasesText(event.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
              </fieldset>
              <div className="flex flex-wrap gap-2">
                <Button disabled={busy} type="submit" size="sm">
                  {busy ? '正在保存…' : '保存到服务器'}
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  type="button"
                  size="sm"
                  onClick={() => setDraft(null)}
                >
                  取消编辑
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-muted/40 p-3">
        <label className="grid min-w-[200px] flex-1 gap-1 text-muted-foreground">
          <span>搜索网站</span>
          <Input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(0);
            }}
            className="h-8 text-xs"
          />
        </label>
        <label className="grid gap-1 text-muted-foreground">
          <span>展示状态</span>
          <NativeSelect
            size="sm"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(0);
            }}
          >
            <option value="all">全部状态</option>
            <option value="active">展示中</option>
            <option value="hidden">已下架</option>
          </NativeSelect>
        </label>
        <span className="text-muted-foreground tabular-nums">{filtered.length} 个匹配</span>
      </div>

      <ul className="space-y-2.5">
        {filtered.slice(clampedPage * 25, (clampedPage + 1) * 25).map((record) => (
          <li
            key={record.entry.id}
            className="flex flex-wrap items-start gap-3 rounded-xl border border-border bg-card p-3.5"
          >
            <input
              type="checkbox"
              aria-label={`选择 ${record.entry.title}`}
              checked={selected.includes(record.entry.id)}
              onChange={(event) =>
                setSelected((current) =>
                  event.target.checked
                    ? [...current, record.entry.id]
                    : current.filter((id) => id !== record.entry.id),
                )
              }
              className="mt-1 size-4 accent-[var(--primary)]"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong className="text-sm font-semibold text-foreground">
                  {record.entry.title}
                </strong>
                <Badge variant={record.hidden ? 'outline' : 'secondary'}>
                  {record.hidden ? '已下架' : '展示中'}
                </Badge>
                <span className="text-muted-foreground">
                  {REGION[record.entry.region]} · {record.entry.category}
                </span>
              </div>
              <a
                href={record.entry.url}
                target="_blank"
                rel="noopener noreferrer"
                className="block truncate text-primary hover:underline"
              >
                {record.entry.url}
              </a>
              <small className="block text-[11px] text-muted-foreground">
                来源：
                <a
                  href={record.entry.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline"
                >
                  {record.entry.sourceName}
                </a>{' '}
                · 内容核对 {new Date(record.entry.verifiedAt).toISOString().slice(0, 10)}
                （不代表实时在线）
              </small>

              {confirm === record.entry.id ? (
                <div
                  className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-[var(--status-warn-bg)] px-3 py-2 text-[var(--status-warn-fg)]"
                  role="alertdialog"
                  aria-label={`确认下架 ${record.entry.title}`}
                >
                  <p>确认从公共目录下架“{record.entry.title}”？之后可恢复。</p>
                  <Button
                    type="button"
                    size="xs"
                    disabled={busy}
                    onClick={() => void toggle(record, true)}
                  >
                    确认下架
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={busy}
                    onClick={() => setConfirm(null)}
                  >
                    取消下架
                  </Button>
                </div>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={busy || draft !== null}
                onClick={() => {
                  setDraft({
                    id: record.entry.id,
                    revision: record.revision,
                    item: directoryItemSchema.strip().parse(record.entry),
                  });
                  setTagsText(record.entry.tags.join(','));
                  setAliasesText(record.entry.aliases.join(','));
                  setError(null);
                }}
              >
                编辑 {record.entry.title}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                disabled={busy || draft !== null}
                onClick={() =>
                  record.hidden ? void toggle(record, false) : setConfirm(record.entry.id)
                }
              >
                {record.hidden ? '恢复' : '下架'} {record.entry.title}
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="xs"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await content.change('navigation', record.entry.id, 'trash');
                    setNotice('已移入回收站，可恢复');
                  })
                }
              >
                删除 {record.entry.title}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      {filtered.length > 25 && (
        <div className="flex items-center justify-end gap-2 text-muted-foreground">
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={clampedPage <= 0}
            onClick={() => setPage((value) => Math.max(0, value - 1))}
          >
            上一页
          </Button>
          <span className="tabular-nums">
            第 {clampedPage + 1} / {pageCount} 页
          </span>
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={clampedPage >= pageCount - 1}
            onClick={() => setPage((value) => value + 1)}
          >
            下一页
          </Button>
        </div>
      )}

      {loaded && filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-center text-muted-foreground">
          没有匹配的网站，请调整搜索或状态筛选。
        </p>
      ) : null}
    </section>
  );
}
