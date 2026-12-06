import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  crystallineSchedule,
  DEFAULT_GAME_DATA,
  fishCorrectionSchema,
  frontlineSchedule,
  siteGameDataSchema,
  type SiteGameData,
} from '@ff14-hub/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { fishingCatalogSchema, type CatalogFish } from '../fish/catalog';
import { usePrivateDraft } from '../pwa/draft-registry';
import { adminRequest } from './ContentLifecycle';
import { invalidateGameData } from './game-data';

const chinaInput = (time: number) =>
  new Date(time + 8 * 3600000).toISOString().slice(0, 16);

export function GameDataPanel() {
  const [draft, setDraft] = useState<SiteGameData>(DEFAULT_GAME_DATA);
  const [revision, setRevision] = useState(0);
  const [ready, setReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState(false);
  const [region, setRegion] = useState<'cn' | 'global'>('cn');
  const [fish, setFish] = useState<CatalogFish[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<CatalogFish | null>(null);
  const [name, setName] = useState('');
  const [bait, setBait] = useState('');
  const [conditions, setConditions] = useState('');
  const [rule, setRule] = useState('null');
  const [source, setSource] = useState('');
  const [reason, setReason] = useState('');
  const [history, setHistory] = useState<{ revision: number; updated_at: number }[]>([]);
  const [previewAt] = useState(Date.now);

  usePrivateDraft(dirty || Boolean(selected) || busy);

  useEffect(() => {
    let alive = true;
    void adminRequest('game-data')
      .then((value) => {
        if (!alive) return;
        const result = value as { revision: number; data: unknown };
        setDraft(siteGameDataSchema.parse(result.data));
        setRevision(result.revision);
        setReady(true);
      })
      .catch(() => setMessage('读取失败，请重新进入此页面'));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void fetch(`/fishing/catalog-${region}.json`)
      .then(async (response) => {
        if (!response.ok) throw new Error('更新响应缺少有效修订');
        return fishingCatalogSchema.parse(await response.json());
      })
      .then((catalog) => {
        if (alive) setFish(catalog.fish);
      })
      .catch(() => setMessage('鱼类基础目录读取失败'));
    return () => {
      alive = false;
    };
  }, [region]);

  const patch = (next: SiteGameData) => {
    setDraft(next);
    setDirty(true);
    setPreview(false);
  };

  const choose = (record: CatalogFish) => {
    const correction = draft.fish.find(
      (item) => item.region === region && item.id === record.id,
    );
    setSelected(record);
    setName(correction?.name ?? record.name);
    setBait((correction?.bait ?? record.bait).join('\n'));
    setConditions((correction?.conditions ?? record.conditions).join('\n'));
    setRule(JSON.stringify(correction ? correction.rule : record.rule, null, 2));
    setSource(correction?.sourceUrl ?? '');
    setReason(correction?.reason ?? '');
  };

  const save = async () => {
    setBusy(true);
    try {
      const data = siteGameDataSchema.parse(draft);
      const result = (await adminRequest('game-data', 'PUT', {
        expectedRevision: revision,
        data,
      })) as { revision: number };
      setRevision(result.revision);
      setDirty(false);
      setPreview(false);
      const msg = `已发布版本 ${result.revision}；网页和在线小组件接口使用同一份规则`;
      setMessage(msg);
      toast.success(msg);
      invalidateGameData();
    } catch (error) {
      const msg = error instanceof Error ? error.message : '发布失败，草稿保留';
      setMessage(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-5 text-xs">
      <header>
        <h3 className="text-base font-bold text-foreground">游戏数据与规则</h3>
        <p className="text-muted-foreground">
          人工修订独立于原始目录，保留来源与原因。发布后无需重新构建；鱼类修订不会自动标为跨源已核实。
        </p>
      </header>

      {message && (
        <output className="block rounded-lg border border-border bg-secondary/50 px-3.5 py-2 text-foreground">
          {message}
        </output>
      )}

      {!ready ? (
        <p className="text-muted-foreground">正在读取…</p>
      ) : (
        <>
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-foreground">PVP 轮换</h4>
            <label className="grid max-w-xs gap-1 text-muted-foreground">
              <span>规则版本</span>
              <Input
                value={draft.pvp.version}
                maxLength={80}
                onChange={(e) =>
                  patch({ ...draft, pvp: { ...draft.pvp, version: e.target.value } })
                }
                className="h-8 text-xs"
              />
            </label>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {(['frontline', 'crystalline'] as const).map((key) => (
                <fieldset
                  key={key}
                  className="space-y-2.5 rounded-xl border border-border bg-muted/35 p-4"
                >
                  <legend className="px-1 font-semibold text-foreground">
                    {key === 'frontline' ? '纷争前线' : '水晶冲突'}
                  </legend>
                  <label className="grid gap-1 text-muted-foreground">
                    <span>锚点时间（北京时间）</span>
                    <Input
                      type="datetime-local"
                      value={chinaInput(draft.pvp[key].anchor)}
                      onChange={(e) => {
                        const anchor = Date.parse(e.target.value + ':00+08:00');
                        if (Number.isFinite(anchor)) {
                          patch({
                            ...draft,
                            pvp: { ...draft.pvp, [key]: { ...draft.pvp[key], anchor } },
                          });
                        }
                      }}
                      className="h-8 text-xs"
                    />
                  </label>
                  <label className="grid gap-1 text-muted-foreground">
                    <span>周期（分钟）</span>
                    <Input
                      type="number"
                      min={1}
                      max={10080}
                      value={draft.pvp[key].period / 60000}
                      onChange={(e) =>
                        patch({
                          ...draft,
                          pvp: {
                            ...draft.pvp,
                            [key]: {
                              ...draft.pvp[key],
                              period: Number(e.target.value) * 60000,
                            },
                          },
                        })
                      }
                      className="h-8 text-xs"
                    />
                  </label>
                  <label className="grid gap-1 text-muted-foreground">
                    <span>锚点对应地图序号（从 1 开始）</span>
                    <Input
                      type="number"
                      min={1}
                      value={draft.pvp[key].anchorIndex + 1}
                      onChange={(e) =>
                        patch({
                          ...draft,
                          pvp: {
                            ...draft.pvp,
                            [key]: {
                              ...draft.pvp[key],
                              anchorIndex: Number(e.target.value) - 1,
                            },
                          },
                        })
                      }
                      className="h-8 text-xs"
                    />
                  </label>
                  <label className="grid gap-1 text-muted-foreground">
                    <span>地图顺序（每行一个，可重复）</span>
                    <textarea
                      rows={5}
                      value={draft.pvp[key].maps.join('\n')}
                      onChange={(e) =>
                        patch({
                          ...draft,
                          pvp: {
                            ...draft.pvp,
                            [key]: { ...draft.pvp[key], maps: e.target.value.split('\n') },
                          },
                        })
                      }
                      className="w-full rounded-md border border-input bg-card p-2 text-xs text-foreground"
                    />
                  </label>
                </fieldset>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-sm font-bold text-foreground">鱼类资料修订</h4>
            <div className="flex flex-wrap items-end gap-3">
              <label className="grid gap-1 text-muted-foreground">
                <span>区服</span>
                <NativeSelect
                  size="sm"
                  value={region}
                  onChange={(e) => {
                    setRegion(e.target.value as typeof region);
                    setSelected(null);
                    setFish([]);
                  }}
                >
                  <option value="cn">国服</option>
                  <option value="global">国际服</option>
                </NativeSelect>
              </label>
              <label className="grid min-w-[200px] flex-1 gap-1 text-muted-foreground">
                <span>搜索鱼名或 ID</span>
                <Input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="h-8 text-xs"
                />
              </label>
            </div>

            {query && (
              <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {fish
                  .filter((record) =>
                    `${record.id} ${record.name} ${record.englishName}`
                      .toLowerCase()
                      .includes(query.trim().toLowerCase()),
                  )
                  .slice(0, 20)
                  .map((record) => (
                    <li key={record.id}>
                      <Button
                        type="button"
                        variant="outline"
                        size="xs"
                        onClick={() => choose(record)}
                        className="w-full justify-start"
                      >
                        {record.name} · {record.id}
                      </Button>
                    </li>
                  ))}
              </ul>
            )}

            {selected && (
              <fieldset className="space-y-2.5 rounded-xl border border-primary/35 bg-secondary/25 p-4">
                <legend className="px-1 font-semibold text-foreground">
                  修订 {selected.name}（{selected.id}）
                </legend>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="grid gap-1 text-muted-foreground">
                    <span>显示名称</span>
                    <Input
                      value={name}
                      maxLength={100}
                      onChange={(e) => setName(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </label>
                  <label className="grid gap-1 text-muted-foreground">
                    <span>核对来源 HTTPS 地址</span>
                    <Input
                      type="url"
                      value={source}
                      onChange={(e) => setSource(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </label>
                  <label className="grid gap-1 text-muted-foreground">
                    <span>鱼饵（每行一个）</span>
                    <textarea
                      value={bait}
                      onChange={(e) => setBait(e.target.value)}
                      rows={3}
                      className="rounded-md border border-input bg-card p-2 text-xs text-foreground"
                    />
                  </label>
                  <label className="grid gap-1 text-muted-foreground">
                    <span>条件说明（每行一个）</span>
                    <textarea
                      value={conditions}
                      onChange={(e) => setConditions(e.target.value)}
                      rows={3}
                      className="rounded-md border border-input bg-card p-2 text-xs text-foreground"
                    />
                  </label>
                  <label className="grid gap-1 text-muted-foreground sm:col-span-2">
                    <span>修订原因</span>
                    <textarea
                      maxLength={600}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      rows={2}
                      className="rounded-md border border-input bg-card p-2 text-xs text-foreground"
                    />
                  </label>
                </div>

                <details className="rounded-lg border border-border bg-card p-3">
                  <summary className="cursor-pointer font-medium text-foreground select-none">
                    高级：结构化预测规则
                  </summary>
                  <p className="mt-1.5 text-muted-foreground">
                    沿用现有规则格式；修改显示说明不会自动改变预测条件。规则为 null 时停止该鱼预测。
                  </p>
                  <textarea
                    rows={12}
                    spellCheck={false}
                    value={rule}
                    onChange={(e) => setRule(e.target.value)}
                    className="mt-2 w-full rounded border border-input bg-muted/35 p-2 font-mono text-[11px]"
                  />
                </details>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="xs"
                    onClick={() => {
                      try {
                        const item = fishCorrectionSchema.parse({
                          region,
                          id: selected.id,
                          fishType: selected.kind,
                          name,
                          bait: bait.split('\n').filter(Boolean),
                          conditions: conditions.split('\n').filter(Boolean),
                          rule: JSON.parse(rule) as unknown,
                          sourceUrl: source,
                          reason,
                        });
                        patch({
                          ...draft,
                          fish: [
                            ...draft.fish.filter(
                              (f) => f.region !== region || f.id !== selected.id,
                            ),
                            item,
                          ],
                        });
                        setSelected(null);
                        setMessage('修订已加入草稿，请预览后发布');
                      } catch {
                        setMessage('请检查规则、来源、名称与修订原因，规则 ID 和区服必须与鱼类一致');
                      }
                    }}
                  >
                    加入发布草稿
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setSelected(null)}
                  >
                    取消
                  </Button>
                </div>
              </fieldset>
            )}

            {draft.fish.length > 0 && (
              <ul className="space-y-1.5">
                {draft.fish.map((item) => (
                  <li
                    key={item.region + item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2"
                  >
                    <span>
                      {item.region} · {item.name} · {item.reason}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        patch({
                          ...draft,
                          fish: draft.fish.filter(
                            (f) => f.region !== item.region || f.id !== item.id,
                          ),
                        })
                      }
                    >
                      撤销修订，恢复原始资料
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                type="button"
                size="sm"
                disabled={busy || !dirty || Boolean(selected)}
                onClick={() => {
                  const parsed = siteGameDataSchema.safeParse(draft);
                  if (!parsed.success) {
                    setMessage(parsed.error.issues.map((i) => i.message).join('；'));
                    return;
                  }
                  setPreview(true);
                }}
              >
                预览变更
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  void adminRequest('game-data/history')
                    .then((value) => setHistory((value as { records: typeof history }).records))
                    .catch(() => setMessage('版本历史读取失败'));
                }}
              >
                版本历史
              </Button>
            </div>

            {preview && (
              <Card className="border-primary/35 bg-secondary/35 py-4 shadow-none">
                <CardContent className="space-y-2.5 px-4">
                  <h4 className="text-sm font-bold text-foreground">发布预览</h4>
                  <p className="text-foreground tabular-nums">
                    鱼类修订 {draft.fish.length} 条；当前版本 {revision} → {revision + 1}
                  </p>
                  <ul className="space-y-1 text-muted-foreground tabular-nums">
                    {frontlineSchedule(previewAt, 3, draft.pvp).map((item) => (
                      <li key={item.startsAt}>
                        {item.date} · {item.current}
                      </li>
                    ))}
                    {crystallineSchedule(previewAt, 3, draft.pvp).map((item) => (
                      <li key={item.startsAt}>
                        {item.startHour}—{item.endHour} · {item.current}
                      </li>
                    ))}
                  </ul>
                  <Button type="button" size="sm" disabled={busy} onClick={() => void save()}>
                    确认发布
                  </Button>
                </CardContent>
              </Card>
            )}

            {history.length > 0 && (
              <ul className="space-y-1.5">
                {history.map((item) => (
                  <li
                    key={item.revision}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 tabular-nums"
                  >
                    <span>
                      版本 {item.revision} · {new Date(item.updated_at).toLocaleString('zh-CN')}
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={dirty || busy || Boolean(selected)}
                      onClick={() => {
                        void adminRequest('game-data/history/' + item.revision)
                          .then((value) => {
                            patch(siteGameDataSchema.parse((value as { data: unknown }).data));
                            setMessage('历史版本已载入草稿，预览发布后才生效');
                          })
                          .catch(() => setMessage('历史版本读取失败'));
                      }}
                    >
                      载入历史版本
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
