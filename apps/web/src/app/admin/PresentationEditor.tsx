import { useState } from 'react';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_HOME,
  withHomeModules,
  type managedPresentationSchema,
} from '@ff14-hub/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import type { SiteSettings } from './site-settings';

function renamedCategoryTarget({
  target,
  from,
  to,
}: Readonly<{ target: string; from: string; to: string }>) {
  if (target === from) return to;
  if (target.startsWith(from + ' / ')) return to + target.slice(from.length);
  return target;
}

type Presentation = ReturnType<typeof managedPresentationSchema.parse>;

export function PresentationEditor({
  value,
  onChange,
}: Readonly<{
  value: SiteSettings['presentation'];
  onChange: (next: Presentation) => void;
}>) {
  const current = value ?? {
    categories: DEFAULT_CATEGORIES,
    home: DEFAULT_HOME,
    categoryAliases: {},
  };
  const [name, setName] = useState('');
  const [children, setChildren] = useState('');
  const [message, setMessage] = useState('');
  const [childDraft, setChildDraft] = useState<Record<string, string>>({});

  const renamedAliases = (from: string, to: string): Record<string, string> => {
    const aliases: Record<string, string> = {};
    for (const [key, target] of Object.entries(current.categoryAliases)) {
      if (key === to) continue;
      const next = renamedCategoryTarget({ target, from, to });
      if (key !== next) aliases[key] = next;
    }
    aliases[from] = to;
    return aliases;
  };

  const rename = (old: string, next: string) => {
    if (!next.trim() || next === old) return;
    if (current.categories.some((group) => group.name === next)) {
      setMessage('分类名称重复');
      return;
    }
    onChange({
      ...current,
      categories: current.categories.map((group) =>
        group.name === old ? { ...group, name: next } : group,
      ),
      categoryAliases: renamedAliases(old, next),
    });
  };

  const layoutDescription: Record<Presentation['home']['layout'], string> = {
    auto: '默认模块顺序为活动、钓鱼、PVP 时，前两项并列，PVP 在第二行通栏；隐藏模块或自定义顺序后会自动适配。',
    balanced: '模块分别排列在左右两列，不再让 PVP 通栏。',
    rows: '模块按照当前顺序逐行排列，不采用特殊通栏。',
  };

  const moduleLabels = {
    events: '活动',
    fishing: '钓鱼',
    pvp: 'PVP',
    notes: '待办',
    market: '市场行情',
    weather: '时间与天气',
    housing: '房屋抽取',
  };

  return (
    <section className="space-y-5 text-xs">
      <div className="space-y-3 rounded-xl border border-border bg-muted/35 p-4">
        <h3 className="text-sm font-bold text-foreground">首页展示</h3>
        <div className="flex flex-wrap gap-3">
          {DEFAULT_HOME.order.map((key) => (
            <label key={key} className="flex items-center gap-1.5 text-foreground">
              <input
                type="checkbox"
                checked={current.home.enabled[key] ?? true}
                onChange={(e) =>
                  onChange({
                    ...current,
                    home: {
                      ...current.home,
                      enabled: { ...current.home.enabled, [key]: e.target.checked },
                    },
                  })
                }
                className="accent-[var(--primary)]"
              />
              <span>{moduleLabels[key]}</span>
            </label>
          ))}
        </div>

        <label className="grid gap-1 text-muted-foreground">
          <span>模块布局</span>
          <NativeSelect
            size="sm"
            value={current.home.layout}
            onChange={(e) =>
              onChange({
                ...current,
                home: {
                  ...current.home,
                  layout: e.target.value as Presentation['home']['layout'],
                },
              })
            }
          >
            <option value="auto">智能布局（活动＋钓鱼并列，PVP 通栏）</option>
            <option value="balanced">双列均衡（模块不跨列）</option>
            <option value="rows">按行排列（保留设置顺序）</option>
          </NativeSelect>
        </label>

        <output className="block text-muted-foreground">
          {layoutDescription[current.home.layout]}
        </output>

        <ol className="flex flex-wrap gap-2">
          {withHomeModules(current.home.order).map((module, index) => (
            <li
              key={module}
              className="flex items-center gap-2 rounded-md border border-border bg-card px-2.5 py-1"
            >
              <span className="font-medium text-foreground">{moduleLabels[module]}</span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={index === 0}
                onClick={() => {
                  const order = withHomeModules(current.home.order);
                  [order[index - 1], order[index]] = [order[index]!, order[index - 1]!];
                  onChange({ ...current, home: { ...current.home, order } });
                }}
              >
                上移
              </Button>
            </li>
          ))}
        </ol>
        <p className="text-muted-foreground">默认顺序不覆盖用户已经自定义的模块顺序。</p>
      </div>

      <div className="space-y-3">
        <div>
          <h3 className="text-sm font-bold text-foreground">主分类与子分类</h3>
          <p className="text-muted-foreground">
            顺序控制前台分类栏；改名和合并通过映射立即作用于已有目录，不需要重新导入。
          </p>
        </div>

        {message && (
          <output className="block rounded-md bg-[var(--status-warn-bg)] px-3 py-1.5 text-[var(--status-warn-fg)]">
            {message}
          </output>
        )}

        <ol className="space-y-3">
          {current.categories.map((group, index) => (
            <Card key={group.name} className="gap-2.5 py-3.5 shadow-none">
              <CardContent className="space-y-2.5 px-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <strong className="text-sm font-semibold text-foreground">{group.name}</strong>
                  <div className="flex gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={index === 0}
                      onClick={() => {
                        const categories = [...current.categories];
                        [categories[index - 1], categories[index]] = [
                          categories[index]!,
                          categories[index - 1]!,
                        ];
                        onChange({ ...current, categories });
                      }}
                    >
                      上移
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      disabled={index === current.categories.length - 1}
                      onClick={() => {
                        const categories = [...current.categories];
                        [categories[index + 1], categories[index]] = [
                          categories[index]!,
                          categories[index + 1]!,
                        ];
                        onChange({ ...current, categories });
                      }}
                    >
                      下移
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="grid gap-1 text-muted-foreground">
                    <span>改名</span>
                    <Input
                      defaultValue={group.name}
                      maxLength={18}
                      onBlur={(e) => rename(group.name, e.target.value.trim())}
                      className="h-8 text-xs"
                    />
                  </label>
                  <label className="grid gap-1 text-muted-foreground">
                    <span>删除并迁移到</span>
                    <NativeSelect
                      size="sm"
                      value=""
                      onChange={(e) => {
                        const target = e.target.value;
                        if (!target) return;
                        onChange({
                          ...current,
                          categories: current.categories.filter((g) => g.name !== group.name),
                          categoryAliases: {
                            ...current.categoryAliases,
                            [group.name]: target,
                            ...Object.fromEntries(
                              group.children.map((sub) => [`${group.name} / ${sub}`, target]),
                            ),
                          },
                        });
                      }}
                    >
                      <option value="">选择目标分类…</option>
                      {current.categories
                        .filter((g) => g.name !== group.name)
                        .map((g) => (
                          <option key={g.name}>{g.name}</option>
                        ))}
                    </NativeSelect>
                  </label>
                </div>

                <SubcategoryEditor
                  group={group}
                  current={current}
                  onChange={onChange}
                  renamedAliases={renamedAliases}
                  childDraft={childDraft}
                  setChildDraft={setChildDraft}
                  setMessage={setMessage}
                />
              </CardContent>
            </Card>
          ))}
        </ol>

        <fieldset className="grid grid-cols-1 gap-2.5 rounded-xl border border-border bg-muted/35 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <legend className="px-1 font-semibold text-foreground">新增分类</legend>
          <label className="grid gap-1 text-muted-foreground">
            <span>主分类名称</span>
            <Input
              value={name}
              maxLength={18}
              onChange={(e) => setName(e.target.value)}
              className="h-8 text-xs"
            />
          </label>
          <label className="grid gap-1 text-muted-foreground">
            <span>子分类（可选，逗号分隔）</span>
            <Input
              value={children}
              onChange={(e) => setChildren(e.target.value)}
              className="h-8 text-xs"
            />
          </label>
          <Button
            type="button"
            size="sm"
            disabled={!name.trim()}
            onClick={() => {
              if (current.categories.some((g) => g.name === name.trim())) {
                setMessage('分类名称重复');
                return;
              }
              onChange({
                ...current,
                categories: [
                  ...current.categories,
                  {
                    name: name.trim(),
                    children: [
                      ...new Set(
                        children
                          .split(/[,，]/)
                          .map((v) => v.trim())
                          .filter(Boolean),
                      ),
                    ],
                  },
                ],
              });
              setName('');
              setChildren('');
            }}
          >
            添加分类到草稿
          </Button>
        </fieldset>
      </div>
    </section>
  );
}

function SubcategoryEditor({
  group,
  current,
  onChange,
  renamedAliases,
  childDraft,
  setChildDraft,
  setMessage,
}: Readonly<{
  group: Presentation['categories'][number];
  current: Presentation;
  onChange: (next: Presentation) => void;
  renamedAliases: (from: string, to: string) => Record<string, string>;
  childDraft: Record<string, string>;
  setChildDraft: (draft: Record<string, string>) => void;
  setMessage: (message: string) => void;
}>) {
  return (
    <details className="rounded-lg border border-border/80 bg-muted/35 p-3">
      <summary className="cursor-pointer font-medium text-foreground select-none">
        子分类（{group.children.length}）
      </summary>
      <div className="mt-2.5 space-y-2">
        {group.children.map((sub, subIndex) => (
          <div key={sub} className="flex flex-wrap items-end gap-2">
            <label className="grid min-w-[160px] flex-1 gap-1 text-muted-foreground">
              <span>子分类名称</span>
              <Input
                defaultValue={sub}
                maxLength={18}
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  if (!next || next === sub) return;
                  if (group.children.includes(next)) {
                    setMessage('子分类名称重复');
                    return;
                  }
                  onChange({
                    ...current,
                    categories: current.categories.map((g) =>
                      g.name === group.name
                        ? { ...g, children: g.children.map((value) => (value === sub ? next : value)) }
                        : g,
                    ),
                    categoryAliases: renamedAliases(group.name + ' / ' + sub, group.name + ' / ' + next),
                  });
                }}
                className="h-8 text-xs"
              />
            </label>
            <Button
              type="button"
              variant="outline"
              size="xs"
              disabled={subIndex === 0}
              onClick={() => {
                const children = [...group.children];
                [children[subIndex - 1], children[subIndex]] = [
                  children[subIndex]!,
                  children[subIndex - 1]!,
                ];
                onChange({
                  ...current,
                  categories: current.categories.map((g) =>
                    g.name === group.name ? { ...g, children } : g,
                  ),
                });
              }}
            >
              上移子分类
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() =>
                onChange({
                  ...current,
                  categories: current.categories.map((g) =>
                    g.name === group.name
                      ? { ...g, children: g.children.filter((value) => value !== sub) }
                      : g,
                  ),
                  categoryAliases: renamedAliases(group.name + ' / ' + sub, group.name),
                })
              }
            >
              移除子分类，网站归回主分类
            </Button>
          </div>
        ))}
        <div className="flex flex-wrap items-end gap-2 pt-1">
          <label className="grid min-w-[160px] flex-1 gap-1 text-muted-foreground">
            <span>新增子分类</span>
            <Input
              maxLength={18}
              value={childDraft[group.name] ?? ''}
              onChange={(e) => setChildDraft({ ...childDraft, [group.name]: e.target.value })}
              className="h-8 text-xs"
            />
          </label>
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={!childDraft[group.name]?.trim()}
            onClick={() => {
              const sub = childDraft[group.name]!.trim();
              if (group.children.includes(sub)) {
                setMessage('子分类名称重复');
                return;
              }
              onChange({
                ...current,
                categories: current.categories.map((g) =>
                  g.name === group.name ? { ...g, children: [...g.children, sub] } : g,
                ),
              });
              setChildDraft({ ...childDraft, [group.name]: '' });
            }}
          >
            添加子分类
          </Button>
        </div>
      </div>
    </details>
  );
}
