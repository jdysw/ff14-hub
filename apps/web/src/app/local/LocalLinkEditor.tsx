import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePrivateDraft } from '../pwa/draft-registry';
import { fetchNavigationMetadata } from './nav-metadata';
import { SiteIcon } from './SiteIcon';
import { localLinkSchema, type LocalData, type LocalStore } from './store';

type SavedLink = LocalData['links'][number];
const editableLink = (link: SavedLink) =>
  JSON.stringify([link.url, link.title, link.category, link.description ?? '', link.faviconUrl ?? '']);

/** 个人网站可直接调整简介，自动识别只是草稿，只有用户按保存才更新本机。 */
export function LocalLinkEditor({
  link,
  store,
}: Readonly<{ link: SavedLink; store: LocalStore }>) {
  const [source, setSource] = useState(link);
  const [title, setTitle] = useState(link.title);
  const [category, setCategory] = useState(link.category);
  const [description, setDescription] = useState(link.description ?? '');
  const [faviconUrl, setFaviconUrl] = useState(link.faviconUrl);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const dirty =
    title !== source.title ||
    category !== source.category ||
    description !== (source.description ?? '') ||
    faviconUrl !== source.faviconUrl;

  usePrivateDraft(dirty || busy);

  if (!dirty && source !== link) {
    setTitle(link.title);
    setCategory(link.category);
    setDescription(link.description ?? '');
    setFaviconUrl(link.faviconUrl);
    setSource(link);
  }

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      await task();
    } catch (error) {
      const msg = error instanceof Error ? error.message : '操作失败，请重试';
      setMessage(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const identify = () =>
    void run(async () => {
      const result = await fetchNavigationMetadata(link.url);
      if (result.title && !title.trim()) setTitle(result.title);
      if (result.description) setDescription(result.description);
      if (result.iconUrl) setFaviconUrl(result.iconUrl);
      setMessage(
        result.description
          ? '已识别网站简介，点击「保存修改」生效。'
          : '网站未提供可识别的简介，可手动填写。',
      );
    });

  const save = () =>
    void run(async () => {
      const next = localLinkSchema.parse({
        ...link,
        title: title.trim(),
        category: category.trim(),
        description: description.trim(),
        ...(faviconUrl ? { faviconUrl } : {}),
      });
      await store.change((document) => {
        const current = document.data.links.find((item) => item.id === link.id);
        if (!current || editableLink(current) !== editableLink(source)) {
          throw new Error('此网站已被同步更新或删除，请重新打开个人导航核对；当前输入尚未保存。');
        }
        current.title = next.title;
        current.category = next.category;
        if (next.category !== link.category) current.categoryCustomized = true;
        if (next.description !== undefined) current.description = next.description;
        else delete current.description;
        if (next.faviconUrl) current.faviconUrl = next.faviconUrl;
        else delete current.faviconUrl;
      });
      setSource(next);
      setMessage('已保存到本机。');
      toast.success('网站资料已保存');
    });

  const remove = () =>
    void run(async () => {
      await store.change((document) => {
        document.data.links = document.data.links.filter((item) => item.id !== link.id);
      });
      toast.success('已移除网站');
    });

  return (
    <li className="flex items-start gap-3 rounded-xl border border-border bg-card p-3.5">
      <SiteIcon url={link.url} title={link.title} faviconUrl={link.faviconUrl} />
      <div className="min-w-0 flex-1 space-y-1">
        <strong className="block text-sm font-semibold text-foreground">{link.title}</strong>
        <small className="block text-xs text-muted-foreground">
          {link.category} · {new URL(link.url).hostname}
        </small>
        {link.description ? (
          <p className="text-xs text-foreground/85">{link.description}</p>
        ) : (
          <small className="block text-xs text-muted-foreground">暂无简介，可自动识别或手动填写</small>
        )}

        <details className="mt-2 rounded-lg border border-border/80 bg-muted/35 p-3">
          <summary className="cursor-pointer text-xs font-semibold text-primary select-none">
            编辑网站资料
          </summary>
          <div className="mt-3 space-y-2.5">
            <label className="grid gap-1 text-xs text-muted-foreground">
              <span>网站名称</span>
              <Input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={100}
                className="h-8 text-xs"
              />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              <span>分类</span>
              <Input
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                maxLength={60}
                className="h-8 text-xs"
              />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              <span>网站简介</span>
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={240}
                rows={3}
                className="w-full min-w-0 rounded-md border border-input bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
            </label>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button type="button" variant="outline" size="xs" disabled={busy} onClick={identify}>
                自动识别简介与图标
              </Button>
              <Button
                type="button"
                size="xs"
                disabled={busy || !title.trim()}
                onClick={save}
              >
                保存修改
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="xs"
                disabled={busy}
                onClick={remove}
              >
                移除网站
              </Button>
            </div>
            {message ? (
              <output className="block text-xs text-muted-foreground">{message}</output>
            ) : null}
          </div>
        </details>
      </div>
    </li>
  );
}
