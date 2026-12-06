import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { toast } from 'sonner';
import type { FishRegion } from '@ff14-hub/shared';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/native-select';
import {
  applyFishcake,
  disconnectFishcake,
  FISHCAKE_SYNC_CHANGED,
  fishcakeConflictLabel,
  mergeFishcakePreview,
  previewFishcake,
  previewFishcakeRestore,
  readFishcakeSettings,
  type FishcakePreview,
} from './fishcake-sync';
import type { LocalStore } from './store';

type ConflictChoices = Map<string, 'local' | 'hub'>;

function FishcakeConflicts({
  conflicts,
  choices,
  busy,
  onChoices,
}: Readonly<{
  conflicts: ReturnType<typeof mergeFishcakePreview>['conflicts'];
  choices: ConflictChoices;
  busy: boolean;
  onChoices: Dispatch<SetStateAction<ConflictChoices>>;
}>) {
  if (conflicts.length === 0) return <p className="text-muted-foreground">没有未解决差异。</p>;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={busy}
          onClick={() => onChoices(new Map(conflicts.map((c) => [c.key, 'local'])))}
        >
          全部差异保留鱼糕
        </Button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={busy}
          onClick={() => onChoices(new Map(conflicts.map((c) => [c.key, 'hub'])))}
        >
          全部差异保留本站
        </Button>
      </div>
      <details className="rounded border border-border bg-card p-2.5">
        <summary className="cursor-pointer font-medium text-foreground select-none">
          逐项选择（{conflicts.length}）
        </summary>
        <div className="mt-2 space-y-2">
          {conflicts.map((conflict) => (
            <label className="grid gap-1 text-muted-foreground" key={conflict.key}>
              <span>{fishcakeConflictLabel(conflict)}</span>
              <NativeSelect
                size="sm"
                aria-label={fishcakeConflictLabel(conflict)}
                value={choices.get(conflict.key) ?? ''}
                disabled={busy}
                onChange={(event) =>
                  onChoices((old) => {
                    const next = new Map(old);
                    if (event.target.value) {
                      next.set(conflict.key, event.target.value as 'local' | 'hub');
                    } else {
                      next.delete(conflict.key);
                    }
                    return next;
                  })
                }
              >
                <option value="">请选择</option>
                <option value="local">鱼糕：{conflict.values.local ? '已标记' : '未标记'}</option>
                <option value="hub">本站：{conflict.values.hub ? '已标记' : '未标记'}</option>
              </NativeSelect>
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}

function FishcakeStatus({
  status,
}: Readonly<{ status: Awaited<ReturnType<typeof readFishcakeSettings>> }>) {
  if (!status) return <p className="text-muted-foreground">尚未连接</p>;
  return (
    <output className="block rounded-md bg-muted/60 px-3 py-1.5 font-medium text-foreground tabular-nums">
      {status.enabled ? '自动互通已启用' : '自动互通已暂停'} ·{' '}
      {status.region === 'cn' ? '国服' : '国际服'}
      {status.lastSync ? ` · 上次成功 ${new Date(status.lastSync).toLocaleString('zh-CN')}` : ''}
    </output>
  );
}

export function FishcakeSyncPanel({ store }: Readonly<{ store: LocalStore }>) {
  const [region, setRegion] = useState<FishRegion>('cn');
  const [preview, setPreview] = useState<FishcakePreview | null>(null);
  const [choices, setChoices] = useState<Map<string, 'local' | 'hub'>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState<Awaited<ReturnType<typeof readFishcakeSettings>>>(null);

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void readFishcakeSettings()
        .then((value) => {
          if (alive) setStatus(value);
        })
        .catch(() => {});
    };
    refresh();
    window.addEventListener(FISHCAKE_SYNC_CHANGED, refresh);
    return () => {
      alive = false;
      window.removeEventListener(FISHCAKE_SYNC_CHANGED, refresh);
    };
  }, []);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      const msg = cause instanceof Error ? cause.message : '互通失败，请重新预览';
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const merged = preview ? mergeFishcakePreview(preview, choices) : null;
  const conflicts = preview ? mergeFishcakePreview(preview).conflicts : [];

  return (
    <Card aria-label="鱼糕实时互通" className="gap-3 py-4 shadow-none">
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-5 pb-0">
        <h3 className="text-base font-bold text-foreground">鱼糕实时互通</h3>
        <Badge variant="secondary">钓获 · 收藏 · 提醒</Badge>
      </CardHeader>

      <CardContent className="space-y-3 px-5 text-xs">
        <p className="text-muted-foreground">
          在同一浏览器中自动双向更新，取消标记也会同步。首次核对差异后启用；请保持本站和一个鱼糕页面打开。
        </p>

        <ol className="list-decimal space-y-1 pl-4 text-foreground/90">
          <li>
            在支持用户脚本的浏览器安装 Tampermonkey 或 Violentmonkey，然后
            <a
              href="/fishcake-sync.user.js"
              target="_blank"
              rel="noopener noreferrer"
              className="ml-1 font-medium text-primary underline"
            >
              安装互通脚本
            </a>
            。
          </li>
          <li>
            <a
              href="https://fish.ffmomola.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary underline"
            >
              打开鱼糕
            </a>
            ，刷新本站和鱼糕，读取进度并核对。
          </li>
        </ol>

        <p className="text-muted-foreground">
          手机浏览器需要支持用户脚本。此连接不经过本站服务器；关闭页面后暂停，也不会自动跨设备同步。鱼糕数据没有区服，请确认绑定的区服。
        </p>

        <label className="grid gap-1 text-muted-foreground">
          <span>互通区服</span>
          <NativeSelect
            size="sm"
            aria-label="鱼糕互通区服"
            value={region}
            disabled={busy}
            onChange={(event) => {
              setRegion(event.target.value as FishRegion);
              setPreview(null);
              setChoices(new Map());
            }}
          >
            <option value="cn">国服</option>
            <option value="global">国际服</option>
          </NativeSelect>
        </label>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                setPreview(null);
                setChoices(new Map());
                setPreview(await previewFishcake(store, region));
              })
            }
          >
            读取并预览鱼糕进度
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || !status}
            onClick={() =>
              void run(async () => {
                await disconnectFishcake();
                setPreview(null);
                toast.success('已断开鱼糕互通');
              })
            }
          >
            断开互通
          </Button>
        </div>

        <FishcakeStatus status={status} />

        {status?.error ? (
          <output className="block rounded-md bg-[var(--status-warn-bg)] px-3 py-1.5 text-[var(--status-warn-fg)]">
            {status.error}
          </output>
        ) : null}

        {status?.backup ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                setPreview(null);
                setChoices(new Map());
                setRegion(status.region);
                setPreview(await previewFishcakeRestore(store));
              })
            }
          >
            预览恢复同步前进度
          </Button>
        ) : null}

        {preview && merged ? (
          <div className="space-y-2.5 rounded-lg border border-primary/30 bg-secondary/35 p-3.5">
            <h4 className="text-sm font-bold text-foreground">核对进度</h4>
            <p className="text-foreground/90">
              鱼糕：{preview.remote.completed.length} 条钓获、{preview.remote.pinned.length} 条收藏、
              {preview.remote.alarmFish.length} 条提醒。差异 {conflicts.length} 项；应用后会更新两边，写入前将保留同步前快照。
            </p>
            {preview.restore ? (
              <p className="font-medium text-[var(--status-warn-fg)]">
                正在预览恢复：确认后将用上一次同步前的本站进度替换两边的钓获、收藏和提醒。其他个人数据保持不变。
              </p>
            ) : null}
            <FishcakeConflicts
              conflicts={conflicts}
              choices={choices}
              busy={busy}
              onChoices={setChoices}
            />
            <p className="font-medium text-foreground">
              应用后：{merged.document.completed.length} 条钓获、{merged.document.pinned.length} 条收藏、
              {merged.document.alarmFish.length} 条提醒。
            </p>
            <Button
              type="button"
              size="sm"
              disabled={busy || merged.conflicts.length > 0}
              onClick={() =>
                void run(async () => {
                  await applyFishcake(store, preview, choices);
                  setPreview(null);
                  toast.success('已启用鱼糕自动互通');
                })
              }
            >
              确认双向同步并启用自动更新
            </Button>
          </div>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-[var(--status-danger-bg)] px-3 py-2 text-[var(--status-danger-fg)]"
          >
            {error}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
