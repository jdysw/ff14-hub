/** 站长可直接在线修改的非敏感全站设置，D1 revision 防止覆盖并发修改。 */
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_HOME,
  managedPresentationSchema,
} from '@ff14-hub/shared';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { calendarAdminSession } from '../events/calendar-admin-session';
import { clearSavedHomeLayout } from '../local/ModuleGrid';
import { usePrivateDraft } from '../pwa/draft-registry';
import { PresentationEditor } from './PresentationEditor';
import {
  DEFAULT_SITE_SETTINGS,
  SITE_SETTINGS_CHANGED,
  type SiteSettings,
  type SiteSettingsDocument,
} from './site-settings';

export function SiteSettingsPanel() {
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [saved, setSaved] = useState(() => JSON.stringify(DEFAULT_SITE_SETTINGS));
  usePrivateDraft(JSON.stringify(draft) !== saved);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async (signal?: AbortSignal) => {
    const token = calendarAdminSession.get();
    if (!token) throw new Error('管理员会话已失效');
    const res = await fetch('/api/v1/admin/settings', {
      credentials: 'omit',
      cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token },
      ...(signal ? { signal } : {}),
    });
    if (res.status === 401) throw new Error('会话已失效，请退出后重新登录');
    if (!res.ok) throw new Error('暂时无法读取站点设置');
    const data = (await res.json()) as SiteSettingsDocument;
    if (!signal?.aborted) {
      setRevision(data.revision);
      setDraft(data.settings);
      setSaved(JSON.stringify(data.settings));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve()
      .then(() => load(controller.signal))
      .catch((e) => {
        if (!controller.signal.aborted) setMessage(e instanceof Error ? e.message : '读取失败');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load]);

  const patch = <K extends keyof SiteSettings>(key: K, value: SiteSettings[K]) =>
    setDraft((old) => ({ ...old, [key]: value }));

  async function save() {
    const token = calendarAdminSession.get();
    if (!token) {
      setMessage('管理员会话已失效');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      managedPresentationSchema.parse(
        draft.presentation ?? {
          categories: DEFAULT_CATEGORIES,
          home: DEFAULT_HOME,
          categoryAliases: {},
        },
      );
      const r = await fetch('/api/v1/admin/settings', {
        method: 'PUT',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedRevision: revision, settings: draft }),
      });
      if (r.status === 409) throw new Error('检测到其他会话已经修改配置。请重新载入后再保存。');
      if (r.status === 401) throw new Error('管理员会话已失效，请退出后登录');
      if (!r.ok) throw new Error('保存失败，请检查输入长度与服务状态');
      const updated = (await r.json()) as SiteSettingsDocument;
      const previousHome = JSON.parse(saved) as SiteSettings;
      if (
        JSON.stringify(previousHome.presentation?.home) !==
        JSON.stringify(updated.settings.presentation?.home)
      ) {
        clearSavedHomeLayout();
      }
      setDraft(updated.settings);
      setRevision(updated.revision);
      setSaved(JSON.stringify(updated.settings));
      window.dispatchEvent(new Event(SITE_SETTINGS_CHANGED));
      const msg = '设置已保存到 Cloudflare D1，公开页面无需重新部署即可生效';
      setMessage(msg);
      toast.success(msg);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '保存失败';
      setMessage(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="space-y-4" aria-label="全站设置">
      <header>
        <h3 className="text-base font-bold text-foreground">全站设置</h3>
        <p className="text-xs text-muted-foreground">
          仅展示类配置可以在线修改。密钥、数据库、域名、CORS 与权限策略不能在网页中修改。
        </p>
      </header>

      {loading ? (
        <output className="block text-xs text-muted-foreground">正在读取站点设置…</output>
      ) : (
        <>
          <Card className="py-4 shadow-none">
            <CardContent className="space-y-3 px-4 text-xs">
              <label className="grid gap-1 text-muted-foreground">
                <span>网站名称</span>
                <Input
                  type="text"
                  required
                  minLength={2}
                  maxLength={48}
                  value={draft.siteName}
                  onChange={(e) => patch('siteName', e.target.value)}
                  className="h-8 text-xs"
                />
              </label>

              <label className="grid gap-1 text-muted-foreground">
                <span>公开公告</span>
                <textarea
                  rows={4}
                  maxLength={500}
                  value={draft.announcement}
                  placeholder="公告将显示在全站页首，可用于维护通知与活动说明"
                  onChange={(e) => patch('announcement', e.target.value)}
                  className="w-full min-w-0 rounded-md border border-input bg-card px-3 py-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
              </label>

              <label className="flex items-center gap-2 text-foreground">
                <input
                  type="checkbox"
                  checked={draft.announcementEnabled}
                  onChange={(e) => patch('announcementEnabled', e.target.checked)}
                  className="accent-[var(--primary)]"
                />
                <span>对所有访客显示公告</span>
              </label>

              <label className="flex items-center gap-2 text-foreground">
                <input
                  type="checkbox"
                  checked={draft.homeCalendarEnabled}
                  onChange={(e) => patch('homeCalendarEnabled', e.target.checked)}
                  className="accent-[var(--primary)]"
                />
                <span>在网站首页允许显示国服活动模块</span>
              </label>

              <p className="text-muted-foreground">
                首页活动模块受全站开关与访客个人偏好共同控制；关闭全站开关不会清除用户偏好和活动数据。
              </p>
            </CardContent>
          </Card>

          <PresentationEditor
            value={draft.presentation}
            onChange={(presentation) => patch('presentation', presentation)}
          />

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              size="sm"
              disabled={saving || draft.siteName.trim().length < 2}
              onClick={() => void save()}
            >
              {saving ? '保存中…' : '保存并立即生效'}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void load().catch((e) => setMessage(String(e)))}
            >
              重新读取
            </Button>
            <small className="text-xs text-muted-foreground tabular-nums">
              配置版本 {revision}
            </small>
          </div>
        </>
      )}

      {message && (
        <output className="block rounded-lg border border-border bg-secondary/50 px-3.5 py-2 text-xs text-foreground">
          {message}
        </output>
      )}
    </section>
  );
}
