import { useState } from 'react';
import { toast } from 'sonner';
import { ZodError } from 'zod';
import {
  parseFishDocument,
  serializeFishDocument,
  type FishDocument,
  type FishRegion,
} from '@ff14-hub/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/native-select';
import { cn } from '@/lib/utils';
import { usePrivateDraft } from '../pwa/draft-registry';
import { recordBackupEvent } from './backup-status';
import { BackupStatusLine } from './BackupStatusLine';
import { FishcakeSyncPanel } from './FishcakeSyncPanel';
import { RemoteSyncPanel } from './RemoteSyncPanel';
import { localBackupSchema, type LocalData, type LocalStore } from './store';

function dataManagementFailure({ cause }: Readonly<{ cause: unknown }>) {
  if (cause instanceof ZodError) return '文件格式不正确，原有数据仍保留。';
  if (cause instanceof Error) return cause.message;
  return '操作失败，原有数据仍保留。';
}

export type DataSection = 'sync' | 'fish' | 'backup';

function downloadJson(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DataManagementPanel({
  store,
  data,
  initialSection = 'sync',
}: Readonly<{ store: LocalStore; data: LocalData; initialSection?: DataSection }>) {
  const [section, setSection] = useState<DataSection>(initialSection);
  const [region, setRegion] = useState<FishRegion>(data.configuration.region);
  const [fishFile, setFishFile] = useState<{ text: string; document: FishDocument } | null>(null);
  const [preferences, setPreferences] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [backup, setBackup] = useState<ReturnType<typeof localBackupSchema.parse> | null>(null);
  const [restoreConfirmed, setRestoreConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  usePrivateDraft(Boolean(fishFile || backup || busy));

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (cause) {
      const msg = dataManagementFailure({ cause });
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4" aria-label="数据管理">
      <header className="space-y-1">
        <h3 className="font-serif text-xl font-bold text-foreground">数据管理</h3>
        <p className="text-xs text-muted-foreground">
          在设备间同步个人资料，导入钓鱼进度，或通过文件备份和恢复。
        </p>
      </header>

      <nav
        className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-muted p-1"
        aria-label="数据管理方式"
      >
        {(
          [
            ['sync', '云端同步'],
            ['fish', '钓鱼导入导出'],
            ['backup', '备份与恢复'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={section === value}
            onClick={() => setSection(value)}
            className={cn(
              'rounded-md px-3 py-1.5 text-xs font-medium transition',
              section === value
                ? 'bg-card font-semibold text-primary shadow-2xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </nav>

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-[var(--status-danger-bg)] px-3.5 py-2 text-xs text-[var(--status-danger-fg)]"
        >
          {error}
        </p>
      ) : null}

      {notice ? (
        <output className="block rounded-lg border border-primary/25 bg-[var(--status-ok-bg)] px-3.5 py-2 text-xs text-[var(--status-ok-fg)]">
          {notice}
        </output>
      ) : null}

      <div hidden={section !== 'sync'} className="space-y-4">
        <FishcakeSyncPanel store={store} />
        <RemoteSyncPanel store={store} />
      </div>

      <section hidden={section !== 'fish'} aria-label="鱼糕数据导入导出">
        <Card className="gap-3 py-4 shadow-none">
          <CardHeader className="px-5 pb-0">
            <h3 className="text-base font-bold text-foreground">鱼糕数据</h3>
          </CardHeader>
          <CardContent className="space-y-3 px-5 text-xs">
            <label className="grid gap-1 text-muted-foreground">
              <span>区服</span>
              <NativeSelect
                size="sm"
                aria-label="本地钓鱼导入区服"
                value={region}
                disabled={busy}
                onChange={(event) => {
                  setRegion(event.target.value as FishRegion);
                  setConfirmed(false);
                }}
              >
                <option value="cn">国服</option>
                <option value="global">国际服</option>
              </NativeSelect>
            </label>
            <p className="text-muted-foreground">鱼糕文件不包含区服信息，请确认所选区服。</p>

            <label className="grid gap-1 text-muted-foreground">
              <span>鱼糕导出文件</span>
              <input
                type="file"
                aria-label="鱼糕导出文件"
                accept=".json,application/json"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  setFishFile(null);
                  setConfirmed(false);
                  if (!file) return;
                  void run(async () => {
                    if (file.size > 1048576) throw new Error('鱼糕文件超过 1 MiB 上限');
                    const text = await file.text();
                    const document = parseFishDocument(text.replace(/^\uFEFF/, ''));
                    setFishFile({ text, document });
                  });
                }}
                className="block w-full text-xs text-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-secondary file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-primary"
              />
            </label>

            {fishFile ? (
              <div className="space-y-2.5 rounded-lg border border-primary/30 bg-secondary/40 p-3.5">
                <p className="font-medium text-foreground">
                  已识别 {new Set(fishFile.document.completed).size} 条已钓获、
                  {new Set(fishFile.document.pinned).size} 条收藏、
                  {new Set(fishFile.document.alarmFish).size} 条提醒。
                </p>
                <label className="flex items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={preferences}
                    disabled={busy}
                    onChange={(event) => {
                      setPreferences(event.target.checked);
                      setConfirmed(false);
                    }}
                    className="accent-[var(--primary)]"
                  />
                  <span>同时合并收藏和提醒（空数组保留现有标记）</span>
                </label>
                <label className="flex items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    aria-label="确认本地导入区服"
                    checked={confirmed}
                    disabled={busy}
                    onChange={(event) => setConfirmed(event.target.checked)}
                    className="accent-[var(--primary)]"
                  />
                  <span>确认将记录合并到{region === 'cn' ? '国服' : '国际服'}</span>
                </label>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !confirmed}
                  onClick={() => {
                    void run(async () => {
                      const count = await store.mergeFish(fishFile.text, region, preferences);
                      const msg = `已在本机合并 ${count} 项记录。`;
                      setNotice(msg);
                      toast.success(msg);
                      setFishFile(null);
                      setConfirmed(false);
                    });
                  }}
                >
                  导入到本机
                </Button>
              </div>
            ) : null}

            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  void run(async () =>
                    downloadJson(
                      serializeFishDocument(await store.exportFish(region)),
                      `ffmomola-data-export-${region}.json`,
                    ),
                  );
                }}
              >
                导出鱼糕兼容进度
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>

      <section hidden={section !== 'backup'} aria-label="本地个人备份">
        <Card className="gap-3 py-4 shadow-none">
          <CardHeader className="px-5 pb-0">
            <h3 className="text-base font-bold text-foreground">备份与恢复</h3>
          </CardHeader>
          <CardContent className="space-y-3 px-5 text-xs">
            <p className="text-muted-foreground">
              数据存于当前浏览器。更换设备或清理站点数据前请导出备份。
            </p>
            <BackupStatusLine />
            <div>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => {
                  void run(async () => {
                    downloadJson(
                      JSON.stringify(await store.exportBackup(), null, 2),
                      'ff14-hub-personal-backup.json',
                    );
                    try {
                      await recordBackupEvent('exportedAt');
                      const msg = '已发起备份下载，请确认文件已保存。';
                      setNotice(msg);
                      toast.success(msg);
                    } catch {
                      setNotice('已发起备份下载，但本机导出时间未能记录，请确认文件已保存。');
                    }
                  });
                }}
              >
                导出全部个人数据
              </Button>
            </div>

            <label className="grid gap-1 text-muted-foreground">
              <span>选择个人备份</span>
              <input
                type="file"
                aria-label="个人备份文件"
                accept=".json,application/json"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  setBackup(null);
                  setRestoreConfirmed(false);
                  if (!file) return;
                  void run(async () => {
                    if (file.size > 8 * 1024 * 1024) throw new Error('备份超过 8 MiB 上限');
                    const parsed: unknown = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
                    setBackup(localBackupSchema.parse(parsed));
                  });
                }}
                className="block w-full text-xs text-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-secondary file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-primary"
              />
            </label>

            {backup ? (
              <div className="space-y-2.5 rounded-lg border border-primary/30 bg-secondary/40 p-3.5">
                <p className="text-foreground">
                  备份包含 {backup.data.links.length} 个个人网站、{backup.data.notes.length} 条备忘。
                  恢复会替换本浏览器的个人数据，请先导出当前备份。
                </p>
                <label className="flex items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={restoreConfirmed}
                    onChange={(event) => setRestoreConfirmed(event.target.checked)}
                    disabled={busy}
                    className="accent-[var(--primary)]"
                  />
                  <span>我已导出当前备份，确认恢复所选个人备份</span>
                </label>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !restoreConfirmed}
                  onClick={() => {
                    void run(async () => {
                      await store.restoreBackup(backup);
                      setBackup(null);
                      try {
                        await recordBackupEvent('restoredAt');
                        const msg = '个人备份已恢复到本机。';
                        setNotice(msg);
                        toast.success(msg);
                      } catch {
                        setNotice('个人备份已恢复，但恢复时间未能记录。');
                      }
                    });
                  }}
                >
                  恢复个人备份
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </section>
    </section>
  );
}
