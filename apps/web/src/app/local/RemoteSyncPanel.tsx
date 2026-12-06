import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import { usePrivateDraft } from '../pwa/draft-registry';
import {
  AUTO_SYNC_STATUS,
  automaticSyncStatus,
  type AutoSyncStatus,
} from './automatic-sync';
import {
  createRemoteClient,
  emptyRemoteConfig,
  mergePersonalData,
  remoteConfigSchema,
  remoteFailureMessage,
  type RemoteConfig,
} from './remote-sync';
import {
  applyRemotePreview,
  previewRemoteSync,
  readRemoteSession,
  REMOTE_SYNC_CHANGED,
  restoreRemoteBackup,
  saveRemoteConfig,
  setRemoteAutomatic,
  type RemoteSyncPreview,
  type RemoteSyncSession,
} from './remote-sync-session';
import type { LocalStore } from './store';

type Saved = RemoteSyncSession;
type Preview = RemoteSyncPreview;

function syncStage(same: boolean, preview: boolean, previousSync: boolean) {
  if (!same) return { step: 1, description: '先保存当前设备的连接配置。' };
  if (preview) return { step: 3, description: '读取成功，请核对差异；读取成功不代表已验证写入权限。' };
  if (previousSync) {
    return {
      step: 4,
      description: '此设备已有同步记录。再次同步时先读取远端，检查是否有新的差异。',
    };
  }
  return {
    step: 2,
    description: '配置已保存在本机，尚未确认远端是否可读。下一步只读取，不写入远端。',
  };
}

function RemotePreview({
  preview,
  merged,
  choices,
  busy,
  onChoice,
  onApply,
}: Readonly<{
  preview: Preview;
  merged: ReturnType<typeof mergePersonalData>;
  choices: Record<string, 'local' | 'remote'>;
  busy: boolean;
  onChoice: (key: string, value: 'local' | 'remote') => void;
  onApply: () => void;
}>) {
  return (
    <div className="space-y-3 rounded-lg border border-primary/30 bg-secondary/35 p-4 text-xs">
      <h4 className="text-sm font-bold text-foreground">同步预览</h4>
      <p className="text-foreground/90">
        {preview.remote ? '已读取远端备份' : '远端文件不存在，将创建新备份'}。合并后{' '}
        {merged.data.links.length} 个网站、{merged.data.notes.length} 条备忘、
        {merged.data.fish.cn.length + merged.data.fish.global.length} 项钓鱼标记。
      </p>
      {merged.conflicts.length > 0 ? (
        <p className="font-medium text-[var(--status-warn-fg)]">
          有 {merged.conflicts.length} 项冲突，请逐项选择；取消标记和删除也会参与比较。
        </p>
      ) : (
        <p className="text-muted-foreground">没有未解决冲突，可以应用同步。</p>
      )}
      {merged.conflicts.map((conflict) => (
        <div className="space-y-2 rounded-md border border-border bg-card p-3" key={conflict.key}>
          <label className="grid gap-1 text-foreground">
            <span className="font-medium">{conflict.label}</span>
            <NativeSelect
              size="sm"
              value={choices[conflict.key] ?? ''}
              onChange={(event) => onChoice(conflict.key, event.target.value as 'local' | 'remote')}
            >
              <option value="">请选择保留哪一份</option>
              <option value="local">
                保留本机{conflict.local === undefined ? '的删除操作' : ''}
              </option>
              <option value="remote">
                保留远端{conflict.remote === undefined ? '的删除操作' : ''}
              </option>
            </NativeSelect>
          </label>
          <details className="text-[11px] text-muted-foreground">
            <summary className="cursor-pointer font-medium select-none">查看两边内容</summary>
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="grid gap-1">
                <span>本机内容</span>
                <textarea
                  readOnly
                  rows={5}
                  value={conflict.local === undefined ? '已删除' : JSON.stringify(conflict.local, null, 2)}
                  className="w-full rounded border border-input bg-muted/40 p-2 font-mono text-[11px]"
                />
              </label>
              <label className="grid gap-1">
                <span>远端内容</span>
                <textarea
                  readOnly
                  rows={5}
                  value={
                    conflict.remote === undefined ? '已删除' : JSON.stringify(conflict.remote, null, 2)
                  }
                  className="w-full rounded border border-input bg-muted/40 p-2 font-mono text-[11px]"
                />
              </label>
            </div>
          </details>
        </div>
      ))}
      <Button type="button" size="sm" disabled={busy || merged.conflicts.length > 0} onClick={onApply}>
        应用双向同步
      </Button>
    </div>
  );
}

function AutomaticSyncControls({
  saved,
  same,
  ready,
  busy,
  status,
  onChange,
}: Readonly<{
  saved: Saved | null;
  same: boolean;
  ready: boolean;
  busy: boolean;
  status: AutoSyncStatus;
  onChange: (enabled: boolean) => void;
}>) {
  const enabled = saved?.automatic ?? false;
  const canEnable = Boolean(saved?.lastSync && saved.baseline && !saved.needsReview);
  return (
    <section
      aria-label="自动同步"
      className="space-y-2 rounded-lg border border-border bg-muted/45 p-3.5 text-xs text-muted-foreground"
    >
      <label className="flex items-center gap-2 font-medium text-foreground">
        <input
          type="checkbox"
          checked={enabled}
          disabled={busy || !same || !ready || (!enabled && !canEnable)}
          onChange={(event) => onChange(event.target.checked)}
          className="accent-[var(--primary)]"
        />
        <span>开启跨设备自动同步</span>
      </label>
      <p>
        连接同一个云端文件的设备会在页面运行期间自动交换修改。打开页面、恢复联网和本机修改后检查，正常每 30 秒检查一次；关闭浏览器后暂停。
      </p>
      {!saved?.lastSync ? <p>先读取远端并确认一次双向同步，再开启自动同步。</p> : null}
      {enabled ? (
        <output aria-live="polite" className="block font-medium text-primary">
          {saved?.needsReview ? '自动同步已暂停，请读取远端预览并确认差异' : status.message}
          {status.checkedAt ? ' · 最近检查 ' + new Date(status.checkedAt).toLocaleTimeString('zh-CN') : ''}
        </output>
      ) : null}
      {enabled && status.kind === 'retry' && !saved?.needsReview ? (
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={busy}
          onClick={() => window.dispatchEvent(new Event(REMOTE_SYNC_CHANGED))}
        >
          立即重试自动同步
        </Button>
      ) : null}
    </section>
  );
}

export function RemoteSyncPanel({ store }: Readonly<{ store: LocalStore }>) {
  const [config, setConfig] = useState<RemoteConfig>(emptyRemoteConfig);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [choices, setChoices] = useState<Record<string, 'local' | 'remote'>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [autoStatus, setAutoStatus] = useState(automaticSyncStatus);

  useEffect(() => {
    let alive = true;
    let initialized = false;
    const refresh = () => {
      void readRemoteSession()
        .then((value) => {
          if (!alive) return;
          setSaved(value);
          if (!initialized) {
            if (value) setConfig(value.config);
            initialized = true;
          }
          setReady(true);
        })
        .catch(() => {
          if (alive) {
            setError('本机同步配置无法读取，请重新保存配置');
            setReady(true);
          }
        });
    };
    const status = () => setAutoStatus(automaticSyncStatus());
    refresh();
    window.addEventListener(REMOTE_SYNC_CHANGED, refresh);
    window.addEventListener(AUTO_SYNC_STATUS, status);
    return () => {
      alive = false;
      window.removeEventListener(REMOTE_SYNC_CHANGED, refresh);
      window.removeEventListener(AUTO_SYNC_STATUS, status);
    };
  }, []);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await action();
    } catch (cause) {
      const msg = remoteFailureMessage(cause);
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  const field = (key: keyof RemoteConfig, value: string) => {
    setConfig((old) => ({ ...old, [key]: value }));
    setPreview(null);
    setChoices({});
  };

  const same = saved && JSON.stringify(config) === JSON.stringify(saved.config);
  usePrivateDraft(
    busy ||
      Boolean(
        !same &&
          (config.url ||
            config.username ||
            config.password ||
            config.accessKey ||
            config.secretKey ||
            config.sessionToken),
      ),
  );
  const merged = preview
    ? mergePersonalData(saved?.baseline ?? null, preview.local, preview.remote, choices)
    : null;
  const stage = syncStage(Boolean(same), preview !== null, Boolean(saved?.lastSync));

  return (
    <Card aria-label="云端同步" className="gap-3 py-4 shadow-none">
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-5 pb-0">
        <h3 className="text-base font-bold text-foreground">云端同步</h3>
        <Badge variant="secondary">WebDAV / S3</Badge>
      </CardHeader>

      <CardContent className="space-y-4 px-5 text-xs">
        <p className="text-muted-foreground">
          在设备间同步收藏、自定义导航、备忘、首页设置和钓鱼进度。凭证在本机加密保存，不会传给本站服务器，也不包含在个人备份中。
        </p>

        <ol className="flex flex-wrap gap-2" aria-label="同步连接步骤">
          {['保存连接配置', '检查连接并读取', '核对差异', '确认应用'].map((label, index) => {
            const current = stage.step === index + 1;
            return (
              <li
                key={label}
                aria-current={current ? 'step' : undefined}
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[11px]',
                  current
                    ? 'border-primary bg-secondary font-semibold text-primary'
                    : 'border-border bg-muted/50 text-muted-foreground',
                )}
              >
                {index + 1}. {label}
              </li>
            );
          })}
        </ol>

        <p className="rounded-md bg-muted/55 px-3 py-2 text-muted-foreground">
          {stage.description}
        </p>

        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              const parsed = remoteConfigSchema.parse(config);
              createRemoteClient(parsed);
              const next = await saveRemoteConfig(parsed);
              setSaved(next);
              setPreview(null);
              const msg = '同步配置已加密保存在本机';
              setMessage(msg);
              toast.success(msg);
            });
          }}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-muted-foreground">
              <span>同步方式</span>
              <NativeSelect
                size="sm"
                value={config.provider}
                disabled={busy}
                onChange={(event) => field('provider', event.target.value)}
              >
                <option value="webdav">WebDAV</option>
                <option value="s3">S3 兼容存储</option>
              </NativeSelect>
            </label>
            <label className="grid gap-1 text-muted-foreground">
              <span>完整文件地址</span>
              <Input
                required
                type="url"
                value={config.url}
                disabled={busy}
                placeholder={
                  config.provider === 'webdav'
                    ? 'https://dav.example.com/ff14/personal.json'
                    : 'https://bucket.s3.region.amazonaws.com/ff14/personal.json'
                }
                onChange={(event) => field('url', event.target.value)}
                className="h-8 text-xs"
              />
            </label>
            {config.provider === 'webdav' ? (
              <>
                <label className="grid gap-1 text-muted-foreground">
                  <span>WebDAV 用户名</span>
                  <Input
                    autoComplete="off"
                    value={config.username}
                    disabled={busy}
                    onChange={(event) => field('username', event.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>WebDAV 密码 / 应用口令</span>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={config.password}
                    disabled={busy}
                    onChange={(event) => field('password', event.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
              </>
            ) : (
              <>
                <label className="grid gap-1 text-muted-foreground sm:col-span-2">
                  <span>S3 Region</span>
                  <Input
                    required
                    value={config.region}
                    disabled={busy}
                    onChange={(event) => field('region', event.target.value)}
                    className="h-8 text-xs"
                  />
                  <small className="text-[11px]">
                    例如 ap-northeast-1；R2 通常为 auto。可使用虚拟主机或路径形式的完整对象地址。
                  </small>
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>Access Key ID</span>
                  <Input
                    required
                    autoComplete="off"
                    value={config.accessKey}
                    disabled={busy}
                    onChange={(event) => field('accessKey', event.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
                <label className="grid gap-1 text-muted-foreground">
                  <span>Secret Access Key</span>
                  <Input
                    required
                    type="password"
                    autoComplete="new-password"
                    value={config.secretKey}
                    disabled={busy}
                    onChange={(event) => field('secretKey', event.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
                <label className="grid gap-1 text-muted-foreground sm:col-span-2">
                  <span>Session Token（可选）</span>
                  <Input
                    type="password"
                    autoComplete="new-password"
                    value={config.sessionToken}
                    disabled={busy}
                    onChange={(event) => field('sessionToken', event.target.value)}
                    className="h-8 text-xs"
                  />
                </label>
              </>
            )}
          </div>
          <Button type="submit" size="sm" disabled={!ready || busy}>
            保存同步配置
          </Button>
        </form>

        <details className="rounded-lg border border-border bg-muted/35 p-3 text-muted-foreground">
          <summary className="cursor-pointer font-medium text-foreground select-none">
            首次连接与跨域配置
          </summary>
          <div className="mt-2 space-y-1.5 leading-relaxed">
            <p>
              先创建父目录或存储桶，文件名建议 personal.json。服务需允许本站 Origin 的
              GET、PUT、OPTIONS 请求，允许 Authorization、Content-Type、If-Match、If-None-Match；S3
              另需允许 x-amz-* 请求头，并暴露 ETag。必须支持条件写，建议为存储桶开启版本历史。
            </p>
            <p>
              远端文件包含个人备忘等内容，请使用私有目录或存储桶。更换设备后需重新填写连接配置；WebDAV
              鱼糕原始文件应使用独立文件名，避免覆盖。
            </p>
          </div>
        </details>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy || !same || !ready}
            onClick={() =>
              void run(async () => {
                setPreview(null);
                setChoices({});
                const result = await previewRemoteSync(store, config);
                setPreview(result);
                setMessage(
                  result.remote
                    ? '连接成功，文件格式和强 ETag 检查通过，尚未写入。'
                    : '远端返回文件不存在，尚未写入；确认应用时才会尝试创建并验证条件写入。',
                );
              })
            }
          >
            读取远端并预览
          </Button>
          <span className="text-muted-foreground tabular-nums">
            {saved?.lastSync
              ? `上次同步 ${new Date(saved.lastSync).toLocaleString('zh-CN')}`
              : '尚未同步'}
          </span>
        </div>

        <AutomaticSyncControls
          saved={saved}
          same={Boolean(same)}
          ready={ready}
          busy={busy}
          status={autoStatus}
          onChange={(enabled) => {
            void run(async () => {
              setSaved(await setRemoteAutomatic(enabled));
              setMessage(enabled ? '自动同步已开启' : '自动同步已关闭，资料仍保留在本机');
            });
          }}
        />

        {preview && merged ? (
          <RemotePreview
            preview={preview}
            merged={merged}
            choices={choices}
            busy={busy}
            onChoice={(key, value) => setChoices((old) => ({ ...old, [key]: value }))}
            onApply={() =>
              void run(async () => {
                const next = await applyRemotePreview(store, preview, choices);
                setSaved(next);
                setPreview(null);
                const msg = '双向同步完成，已保留本次同步前的本机快照';
                setMessage(msg);
                toast.success(msg);
              })
            }
          />
        ) : null}

        {saved?.backup ? (
          <div>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={busy}
              onClick={() => {
                if (window.confirm('恢复上一次同步前的本机数据？远端文件不会改变。')) {
                  void run(async () => {
                    await restoreRemoteBackup(store);
                    setMessage('已恢复上一次同步前的本机数据，请重新预览再同步');
                    setPreview(null);
                  });
                }
              }}
            >
              恢复同步前的本机快照
            </Button>
          </div>
        ) : null}

        {message ? (
          <output className="block rounded-lg border border-primary/25 bg-[var(--status-ok-bg)] px-3 py-2 text-[var(--status-ok-fg)]">
            {message}
          </output>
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
