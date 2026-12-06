import { useEffect, useState } from 'react';
import { ArrowUpRight, CheckSquare, Clock, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { usePrivateDraft } from '../pwa/draft-registry';
import { NOTIFICATION_SETTINGS_CHANGED, type NotificationSettings } from './local-notifications';
import { readDeviceRecord } from './secure-storage';
import type { LocalData, LocalStore } from './store';

type Todo = LocalData['notes'][number];

const inputTime = (time?: number) =>
  time === undefined
    ? ''
    : new Date(time - new Date(time).getTimezoneOffset() * 60000).toISOString().slice(0, 16);

const actual = (time: number) =>
  new Intl.DateTimeFormat('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(time);

function relativeDuration(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  if (days) return `${days} 天`;
  const hours = Math.floor(seconds / 3600);
  if (hours) return `${hours} 小时`;
  return `${Math.max(1, Math.ceil(seconds / 60))} 分钟`;
}

function notificationDescription(settings: NotificationSettings | null): string {
  if (settings?.error) return `通知登记异常：${settings.error}`;
  if (settings?.token) return '后台通知已连接；最近 30 项待办会登记，投递可能有约 5 分钟延迟。';
  if (settings?.browser) return '仅网页打开且浏览器允许通知时提醒。';
  return '通知尚未启用，设置时间后仍需在通知设置中连接渠道。';
}

export function todoStatus(note: Todo, now: number) {
  const end = note.endsAt;
  const start = note.startsAt;
  const target = start !== undefined && start > now ? start : end;
  if (target === undefined) {
    return note.remindAt === undefined ? '' : `${actual(note.remindAt)} 提醒`;
  }
  const seconds = Math.ceil(Math.abs(target - now) / 1000);
  let prefix = '剩余';
  if (target < now) prefix = '已逾期';
  else if (target === start) prefix = '距开始';
  return `${prefix} ${relativeDuration(seconds)}`;
}

export function TodoBoard({
  data,
  store,
  expanded = false,
  onExpand,
}: Readonly<{
  data: LocalData;
  store: LocalStore;
  expanded?: boolean;
  onExpand?: () => void;
}>) {
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [times, setTimes] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [starts, setStarts] = useState('');
  const [ends, setEnds] = useState('');
  const [reminder, setReminder] = useState('');
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [undo, setUndo] = useState<Todo | null>(null);
  const [notificationInfo, setNotificationInfo] = useState(
    '通知尚未启用，设置时间后仍需在通知设置中连接渠道。',
  );

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void readDeviceRecord<NotificationSettings>('notifications')
        .then((settings) => {
          if (alive) setNotificationInfo(notificationDescription(settings));
        })
        .catch(() => undefined);
    };
    refresh();
    window.addEventListener(NOTIFICATION_SETTINGS_CHANGED, refresh);
    return () => {
      alive = false;
      window.removeEventListener(NOTIFICATION_SETTINGS_CHANGED, refresh);
    };
  }, []);

  usePrivateDraft(Boolean(title || text || busy || editing));
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const run = async (action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，输入仍保留');
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setTitle('');
    setText('');
    setStarts('');
    setEnds('');
    setReminder('');
    setEditing(null);
    setTimes(false);
  };

  const toggleNote = (note: Todo) => {
    void run(async () => {
      await store.change((document) => {
        const current = document.data.notes.find((n) => n.id === note.id);
        if (current) current.completed = !current.completed;
      });
      setUndo(note);
    });
  };

  const deleteNote = (note: Todo) => {
    void run(async () => {
      await store.change((document) => {
        document.data.notes = document.data.notes.filter((n) => n.id !== note.id);
      });
      setUndo(note);
    });
  };

  const edit = (note: Todo) => {
    setTitle(note.title);
    setText(note.text);
    setStarts(inputTime(note.startsAt));
    setEnds(inputTime(note.endsAt));
    setReminder(inputTime(note.remindAt));
    setEditing(note.id);
    setTimes(true);
  };

  const items = data.notes
    .filter((note) => Boolean(note.completed) === completed)
    .slice()
    .sort(
      (a, b) =>
        (a.endsAt ?? a.startsAt ?? a.remindAt ?? Infinity) -
        (b.endsAt ?? b.startsAt ?? b.remindAt ?? Infinity),
    );

  const pendingCount = data.notes.filter((n) => !n.completed).length;

  const content = (
    <div className="space-y-3.5">
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            const startsAt = starts ? Date.parse(starts) : undefined;
            const endsAt = ends ? Date.parse(ends) : undefined;
            const remindAt = reminder ? Date.parse(reminder) : undefined;
            if ([startsAt, endsAt, remindAt].some((time) => time !== undefined && !Number.isFinite(time))) {
              throw new Error('请填写有效时间');
            }
            if (startsAt !== undefined && endsAt !== undefined && endsAt <= startsAt) {
              throw new Error('截止时间必须晚于开始时间');
            }
            if (remindAt !== undefined && remindAt <= Date.now()) {
              throw new Error('提醒时间应晚于当前时间');
            }
            await store.change((document) => {
              const old = document.data.notes.find((note) => note.id === editing);
              if (editing && !old) throw new Error('此待办已在其他页面删除，请重新添加');
              const note = {
                id: old?.id ?? crypto.randomUUID(),
                title: title.trim(),
                text,
                completed: old?.completed ?? false,
                ...(startsAt !== undefined ? { startsAt } : {}),
                ...(endsAt !== undefined ? { endsAt } : {}),
                ...(remindAt !== undefined ? { remindAt } : {}),
              };
              if (old) document.data.notes[document.data.notes.indexOf(old)] = note;
              else document.data.notes.push(note);
              document.data.configuration.visible.notes = true;
            });
            reset();
          });
        }}
      >
        <div className="flex items-center gap-2">
          <Input
            aria-label="待办标题"
            placeholder="添加待办…"
            value={title}
            maxLength={100}
            required
            onChange={(event) => setTitle(event.target.value)}
            className="min-w-0 flex-1"
          />
          <Button
            type="button"
            variant={times ? 'secondary' : 'outline'}
            size="sm"
            aria-expanded={times}
            onClick={() => setTimes(!times)}
          >
            <Clock className="size-3.5" aria-hidden="true" />
            <span>时间</span>
          </Button>
          <Button type="submit" size="sm" disabled={busy || !title.trim()}>
            {editing ? '保存' : '添加'}
          </Button>
        </div>

        {times && (
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/40 p-3 sm:grid-cols-2">
            <label className="grid gap-1 text-xs text-muted-foreground">
              <span>开始时间</span>
              <Input
                type="datetime-local"
                value={starts}
                onChange={(e) => setStarts(e.target.value)}
                className="h-8 text-xs"
              />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              <span>截止时间</span>
              <Input
                type="datetime-local"
                value={ends}
                onChange={(e) => setEnds(e.target.value)}
                className="h-8 text-xs"
              />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              <span>提醒时间</span>
              <Input
                type="datetime-local"
                value={reminder}
                onChange={(e) => setReminder(e.target.value)}
                className="h-8 text-xs"
              />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              <span>备注</span>
              <textarea
                value={text}
                maxLength={10000}
                rows={2}
                onChange={(e) => setText(e.target.value)}
                className="w-full min-w-0 rounded-md border border-input bg-card px-2.5 py-1.5 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
            </label>
            <small className="text-[11px] text-muted-foreground sm:col-span-2">
              使用本机时区；通知需在设置中启用。后台通知可能有约 5 分钟延迟。
            </small>
          </div>
        )}

        {editing && (
          <Button type="button" variant="ghost" size="xs" onClick={reset}>
            取消编辑
          </Button>
        )}
      </form>

      <nav className="flex gap-4 border-b border-border" aria-label="待办状态">
        <button
          type="button"
          aria-pressed={!completed}
          onClick={() => setCompleted(false)}
          className={cn(
            'border-b-2 px-1 py-2 text-xs font-medium transition',
            !completed
              ? 'border-primary font-semibold text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          待完成 {pendingCount}
        </button>
        <button
          type="button"
          aria-pressed={completed}
          onClick={() => setCompleted(true)}
          className={cn(
            'border-b-2 px-1 py-2 text-xs font-medium transition',
            completed
              ? 'border-primary font-semibold text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          已完成
        </button>
      </nav>

      {error && (
        <p
          role="alert"
          className="rounded-md bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger-fg)]"
        >
          {error}
        </p>
      )}

      <ul className="divide-y divide-border/80 group-data-[wide=true]/slot:grid group-data-[wide=true]/slot:grid-cols-2 group-data-[wide=true]/slot:gap-x-6">
        {items.slice(0, expanded ? 100 : 5).map((note) => {
          const overdue = note.endsAt !== undefined && note.endsAt < now && !note.completed;
          return (
            <li
              key={note.id}
              className={cn(
                '-mx-1.5 flex items-start gap-2.5 rounded-lg px-1.5 py-2.5 transition-colors hover:bg-muted/35',
                note.completed && 'opacity-70',
              )}
            >
              <input
                type="checkbox"
                aria-label={`完成 ${note.title}`}
                checked={Boolean(note.completed)}
                disabled={busy}
                onChange={() => toggleNote(note)}
                className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
              />
              <button
                type="button"
                onClick={() => edit(note)}
                className="min-w-0 flex-1 text-left transition hover:text-primary"
              >
                <strong
                  className={cn(
                    'block text-sm font-semibold break-words text-foreground',
                    note.completed && 'line-through text-muted-foreground',
                  )}
                >
                  {note.title}
                </strong>
                {note.text && (
                  <span className="mt-0.5 line-clamp-2 block text-xs whitespace-pre-wrap text-muted-foreground">
                    {note.text}
                  </span>
                )}
              </button>
              <div
                className={cn(
                  'shrink-0 text-right text-xs tabular-nums',
                  overdue ? 'font-medium text-[var(--status-danger-fg)]' : 'text-primary',
                )}
              >
                <span>{todoStatus(note, now)}</span>
                {(note.startsAt !== undefined || note.endsAt !== undefined) && (
                  <small className="block text-[11px] text-muted-foreground">
                    {note.startsAt !== undefined ? `开始 ${actual(note.startsAt)}` : ''}
                    {note.startsAt !== undefined && note.endsAt !== undefined ? ' · ' : ''}
                    {note.endsAt !== undefined ? `截止 ${actual(note.endsAt)}` : ''}
                  </small>
                )}
              </div>
              {expanded && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  disabled={busy}
                  aria-label={`删除 ${note.title}`}
                  onClick={() => deleteNote(note)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      {!items.length && (
        <p className="py-2 text-xs text-muted-foreground">
          {completed ? '还没有已完成事项' : '暂时没有待办，随手记一件吧。'}
        </p>
      )}

      {!expanded && items.length > 5 && onExpand && (
        <Button type="button" variant="outline" size="xs" onClick={onExpand}>
          查看其余 {items.length - 5} 项
        </Button>
      )}

      {times && (
        <output className="block text-[11px] text-muted-foreground">{notificationInfo}</output>
      )}

      {undo && (
        <output className="flex items-center justify-between gap-2 rounded-md bg-secondary/70 px-3 py-1.5 text-xs text-foreground">
          <span>已更新“{undo.title}”</span>
          <Button
            type="button"
            variant="link"
            size="xs"
            disabled={busy}
            className="h-auto p-0 text-primary"
            onClick={() =>
              void run(async () => {
                await store.change((document) => {
                  const i = document.data.notes.findIndex((n) => n.id === undo.id);
                  if (i < 0) document.data.notes.push(undo);
                  else document.data.notes[i]!.completed = Boolean(undo.completed);
                });
                setUndo(null);
              })
            }
          >
            撤销
          </Button>
        </output>
      )}
    </div>
  );

  if (expanded) {
    return (
      <section className="space-y-4" aria-label="我的待办">
        {content}
      </section>
    );
  }

  return (
    <Card
      role="region"
      className="gap-3 py-4"
      aria-label="我的待办"
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-5 pb-0">
        <div className="flex items-center gap-2.5">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-[var(--mod-todo-bg)] text-[var(--mod-todo-fg)]"
            aria-hidden="true"
          >
            <CheckSquare className="size-4" />
          </span>
          <h3 className="font-serif text-[21px] leading-tight font-bold text-foreground">
            我的待办
          </h3>
          {pendingCount > 0 && (
            <span
              aria-hidden="true"
              className="rounded-full bg-[var(--mod-todo-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--mod-todo-fg)] tabular-nums"
            >
              {pendingCount} 待办
            </span>
          )}
        </div>
        {onExpand && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onExpand}
            className="text-primary"
          >
            <span>全部待办</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Button>
        )}
      </CardHeader>
      <CardContent className="px-5">{content}</CardContent>
    </Card>
  );
}
