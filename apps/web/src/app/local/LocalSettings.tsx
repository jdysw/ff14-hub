import { useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight } from 'lucide-react';
import { toast } from 'sonner';
import { ZodError } from 'zod';
import { withHomeModules, type FishRegion } from '@ff14-hub/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import { forEachSequential } from '../../../../../packages/shared/src/sequential-tasks.mjs';
import { usePrivateDraft } from '../pwa/draft-registry';
import { DataManagementPanel, type DataSection } from './DataManagementPanel';
import { LocalLinkEditor } from './LocalLinkEditor';
import { LocalNotificationPanel } from './LocalNotificationPanel';
import { clearSavedHomeLayout } from './ModuleGrid';
import { fetchNavigationMetadata } from './nav-metadata';
import { localLinkSchema, type HomeSection, type LocalData, type LocalStore } from './store';
import { TodoBoard } from './TodoBoard';

function localSettingsFailure({ cause }: Readonly<{ cause: unknown }>) {
  if (cause instanceof ZodError) {
    return '文件或输入格式不正确，请检查后重试；原有数据仍保留。';
  }
  if (cause instanceof Error) return cause.message;
  return '操作失败，原有数据仍保留。';
}

const labels: Record<HomeSection, string> = {
  events: '国服活动',
  fishing: '钓鱼',
  pvp: 'PVP 战场',
  notes: '我的待办',
  market: '市场行情',
  weather: '时间与天气',
  housing: '房屋抽取',
};

export type SettingsTab = 'home' | 'links' | 'notes' | 'data' | 'notifications';

export function LocalSettings({
  store,
  data,
  onSaved,
  onAdmin,
  adminAuthenticated = false,
  initialTab = 'home',
  initialDataSection = 'sync',
}: Readonly<{
  store: LocalStore;
  data: LocalData;
  onSaved: () => void;
  onAdmin?: () => void;
  adminAuthenticated?: boolean;
  initialTab?: SettingsTab;
  initialDataSection?: DataSection;
}>) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [category, setCategory] = useState('常用网站');
  const [description, setDescription] = useState('');
  const [faviconUrl, setFaviconUrl] = useState<string | undefined>(undefined);
  const [recognizing, setRecognizing] = useState(false);

  usePrivateDraft(Boolean(title || url || description || busy || recognizing));

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
      onSaved();
    } catch (cause) {
      const msg = localSettingsFailure({ cause });
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const applyRecognizedDescription = (
    link: LocalData['links'][number],
    metadata: Awaited<ReturnType<typeof fetchNavigationMetadata>>,
    onChanged: () => void,
  ) =>
    store.change((document) => {
      const current = document.data.links.find((item) => item.id === link.id);
      if (current && !current.description?.trim() && current.url === link.url) {
        current.description = metadata.description;
        if (metadata.iconUrl) current.faviconUrl = metadata.iconUrl;
        onChanged();
      }
    });

  const changeModuleWidth = (section: HomeSection, checked: boolean) => {
    void run(async () => {
      await store.change((document) => {
        const selected = document.data.configuration.fullWidth ?? [];
        document.data.configuration.fullWidth = checked
          ? [...new Set([...selected, section])]
          : selected.filter((item) => item !== section);
      });
    });
  };

  const move = (section: HomeSection, delta: number) => {
    void run(async () => {
      await store.change((document) => {
        const order = withHomeModules(document.data.configuration.order);
        document.data.configuration.order = order;
        const index = order.indexOf(section);
        const other = order[index + delta];
        if (other) {
          order[index + delta] = section;
          order[index] = other;
          document.data.configuration.orderCustomized = true;
        }
      });
    });
  };

  const orderedModules = withHomeModules(data.configuration.order);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:items-start">
      <aside className="space-y-4 rounded-2xl border border-border/85 bg-card p-4 shadow-[0_1px_2px_rgba(25,43,48,0.04),0_8px_24px_-16px_rgba(25,43,48,0.10)] lg:sticky lg:top-20">
        <h2 className="font-serif text-xl font-bold text-foreground">
          <button type="button" onClick={onAdmin} className="hover:text-primary">
            设置
          </button>
        </h2>
        <nav className="flex flex-wrap gap-1 lg:flex-col" aria-label="设置分类">
          {(
            [
              ['home', '首页'],
              ['links', '个人导航'],
              ['notes', '待办'],
              ['data', '数据管理'],
              ['notifications', '通知'],
            ] as const
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              aria-current={activeTab === value ? 'page' : undefined}
              onClick={() => setActiveTab(value)}
              className={cn(
                'rounded-xl px-3 py-2 text-left text-xs font-medium transition lg:w-full lg:text-sm',
                activeTab === value
                  ? 'bg-secondary font-semibold text-primary shadow-2xs'
                  : 'text-muted-foreground hover:bg-muted/75 hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="border-t border-border pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onAdmin}
            className="w-full justify-between px-2 text-xs text-primary"
          >
            <span>{adminAuthenticated ? '站点管理后台' : '管理员登录'}</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      </aside>

      <div className="min-w-0 space-y-5">
        <div hidden={activeTab !== 'data'}>
          <DataManagementPanel store={store} data={data} initialSection={initialDataSection} />
        </div>

        {activeTab === 'notifications' ? <LocalNotificationPanel store={store} /> : null}

        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-[var(--status-danger-bg)] px-4 py-2.5 text-xs text-[var(--status-danger-fg)]"
          >
            {error}
          </p>
        ) : null}

        {notice ? (
          <output className="block rounded-lg border border-primary/25 bg-[var(--status-ok-bg)] px-4 py-2.5 text-xs text-[var(--status-ok-fg)]">
            {notice}
          </output>
        ) : null}

        <section hidden={activeTab !== 'home'} className="space-y-4">
          <h3 className="font-serif text-xl font-bold text-foreground">首页模块</h3>
          <Card className="gap-0 divide-y divide-border/80 py-0">
            {orderedModules.map((section, index) => (
              <div
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
                key={section}
              >
                <label className="flex items-center gap-2 font-medium text-foreground">
                  <input
                    type="checkbox"
                    checked={data.configuration.visible[section] ?? true}
                    disabled={busy}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      void run(async () => {
                        await store.change((document) => {
                          document.data.configuration.visible[section] = checked;
                        });
                      });
                    }}
                    className="size-4 accent-[var(--primary)]"
                  />
                  <span>{labels[section]}</span>
                </label>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={data.configuration.fullWidth?.includes(section) ?? false}
                      disabled={busy}
                      aria-label={labels[section] + '单独占一行'}
                      onChange={(event) => changeModuleWidth(section, event.target.checked)}
                      className="accent-[var(--primary)]"
                    />
                    <span>单独占一行</span>
                  </label>

                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={busy || index === 0}
                      aria-label={`上移${labels[section]}`}
                      onClick={() => move(section, -1)}
                    >
                      <ArrowUp className="size-3" aria-hidden="true" />
                      <span>上移</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={busy || index === orderedModules.length - 1}
                      aria-label={`下移${labels[section]}`}
                      onClick={() => move(section, 1)}
                    >
                      <ArrowDown className="size-3" aria-hidden="true" />
                      <span>下移</span>
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </Card>

          <Card className="gap-3 py-4 shadow-none">
            <CardContent className="space-y-3 px-4 text-xs text-muted-foreground">
              <p>
                勾选“单独占一行”后，该模块在大屏占满整行，内容会横向展开；手机上仍按屏幕宽度纵排。布局会记住上次位置，刷新和倒计时不会重新交换模块。
              </p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  clearSavedHomeLayout();
                  const msg = '已清除本机布局记忆，下次打开首页将重新计算排布。';
                  setNotice(msg);
                  toast.success(msg);
                }}
              >
                重新计算首页布局
              </Button>
            </CardContent>
          </Card>

          <label className="flex items-center gap-3 text-xs font-medium text-foreground">
            <span>默认钓鱼区服</span>
            <NativeSelect
              size="sm"
              value={data.configuration.region}
              disabled={busy}
              onChange={(event) => {
                const next = event.target.value as FishRegion;
                void run(async () => {
                  await store.change((document) => {
                    document.data.configuration.region = next;
                  });
                });
              }}
            >
              <option value="cn">国服</option>
              <option value="global">国际服</option>
            </NativeSelect>
          </label>
        </section>

        <section hidden={activeTab !== 'links'} className="space-y-4">
          <div className="space-y-1">
            <h3 className="font-serif text-xl font-bold text-foreground">个人导航</h3>
            <p className="text-xs text-muted-foreground">
              新增网站后可自动提取公开网页简介；获取失败不影响添加。简介支持手动编辑，所有个人资料仅保存于此浏览器。
            </p>
          </div>

          <Card className="py-4 shadow-none">
            <CardContent className="px-4">
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(async () => {
                    const site = url.trim();
                    const detected = description.trim()
                      ? null
                      : await fetchNavigationMetadata(site).catch(() => null);
                    const icon = faviconUrl ?? detected?.iconUrl ?? undefined;
                    const link = localLinkSchema.parse({
                      id: crypto.randomUUID(),
                      title: title.trim() || detected?.title || '未命名网站',
                      url: site,
                      category: category.trim() || '常用网站',
                      favorite: false,
                      description: description.trim() || detected?.description || '',
                      ...(icon ? { faviconUrl: icon } : {}),
                    });
                    await store.change((document) => {
                      document.data.links.push(link);
                    });
                    setTitle('');
                    setUrl('');
                    setDescription('');
                    setFaviconUrl(undefined);
                    if (!link.description) {
                      setNotice('已添加网站。自动识别暂未取得简介，可在下方手动补充。');
                    } else {
                      toast.success('已添加网站');
                    }
                  });
                }}
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    <span>网站名称</span>
                    <Input
                      required
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      maxLength={100}
                    />
                  </label>
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    <span>HTTPS 地址</span>
                    <Input
                      required
                      type="url"
                      value={url}
                      onChange={(event) => {
                        setUrl(event.target.value);
                        setFaviconUrl(undefined);
                      }}
                    />
                  </label>
                </div>

                <label className="grid gap-1 text-xs text-muted-foreground">
                  <span>分类</span>
                  <Input
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                    maxLength={60}
                  />
                </label>

                <label className="grid gap-1 text-xs text-muted-foreground">
                  <span>网页简介</span>
                  <textarea
                    value={description}
                    onChange={(event) => setDescription(event.target.value)}
                    rows={3}
                    maxLength={240}
                    placeholder="可手动填写，留空将在添加时自动识别。"
                    className="w-full min-w-0 rounded-md border border-input bg-card px-3 py-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  />
                </label>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy || recognizing || !url.trim()}
                    onClick={() => {
                      setRecognizing(true);
                      setError(null);
                      void fetchNavigationMetadata(url.trim())
                        .then((metadata) => {
                          if (metadata.title && !title.trim()) setTitle(metadata.title);
                          if (metadata.description) setDescription(metadata.description);
                          if (metadata.iconUrl) setFaviconUrl(metadata.iconUrl);
                          setNotice(
                            metadata.description
                              ? '已提取网站简介，可进一步修改后保存。'
                              : '网页没有提供可识别的简介，可自行填写。',
                          );
                        })
                        .catch((cause) =>
                          setError(cause instanceof Error ? cause.message : '自动识别失败'),
                        )
                        .finally(() => setRecognizing(false));
                    }}
                  >
                    {recognizing ? '正在识别…' : '自动获取简介'}
                  </Button>
                  <Button type="submit" size="sm" disabled={busy || recognizing}>
                    添加网站
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <h4 className="text-sm font-bold text-foreground">已添加的网站</h4>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={
                busy ||
                recognizing ||
                data.links.every((link) => Boolean(link.description?.trim()))
              }
              onClick={() => {
                void run(async () => {
                  const pending = data.links
                    .filter((link) => !link.description?.trim())
                    .slice(0, 10);
                  let updated = 0;
                  const countUpdated = () => {
                    updated++;
                  };
                  await forEachSequential(pending, async (link) => {
                    const metadata = await fetchNavigationMetadata(link.url).catch(() => null);
                    if (!metadata?.description) return;
                    await applyRecognizedDescription(link, metadata, countUpdated);
                  });
                  setNotice(`补全 ${updated} 条简介；未识别的网站仍可手动编辑。`);
                });
              }}
            >
              批量补全缺失简介（每次最多 10 条）
            </Button>
          </div>

          <ul className="space-y-3">
            {data.links.map((link) => (
              <LocalLinkEditor key={link.id} link={link} store={store} />
            ))}
          </ul>
        </section>

        <section hidden={activeTab !== 'notes'}>
          <TodoBoard data={data} store={store} expanded />
        </section>
      </div>
    </div>
  );
}
