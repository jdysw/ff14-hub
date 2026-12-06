/** 统一全站 owner 后台：只在服务器验证当前会话后呈现可编辑功能。 */
import { useEffect, useState } from 'react';
import { ArrowLeft, LogOut } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { CalendarAdminAccess } from '../events/CalendarAdminAccess';
import { CalendarAdminPanel } from '../events/CalendarAdminPanel';
import { calendarAdminSession, useCalendarAdminSession } from '../events/calendar-admin-session';
import { hasAnyPrivateDraft } from '../pwa/draft-registry';
import { RecyclePanel } from './ContentLifecycle';
import { GameDataPanel } from './GameDataPanel';
import { OperationsPanel } from './OperationsPanel';
import { SiteDirectoryPanel } from './SiteDirectoryPanel';
import { SiteSettingsPanel } from './SiteSettingsPanel';

type Tab = 'overview' | 'settings' | 'calendar' | 'security' | 'directory' | 'recycle' | 'gameData';
type Gate = 'checking' | 'ready' | 'signedOut' | 'failed';

export function SiteAdminPage({ onClose }: { readonly onClose: () => void }) {
  const session = useCalendarAdminSession();
  const [gate, setGate] = useState<Gate>('checking');
  const [tab, setTab] = useState<Tab>('overview');

  const changeTab = (next: Tab) => {
    if (next === tab) return;
    if (
      hasAnyPrivateDraft() &&
      !window.confirm('当前有未保存的输入，离开会丢弃这些修改。是否继续？')
    ) {
      return;
    }
    setTab(next);
  };

  useEffect(() => {
    const token = calendarAdminSession.get();
    if (!token) {
      void Promise.resolve().then(() => setGate('signedOut'));
      return;
    }
    const controller = new AbortController();
    void fetch('/api/v1/admin/session', {
      credentials: 'omit',
      cache: 'no-store',
      signal: controller.signal,
      headers: { Authorization: 'Bearer ' + token },
    })
      .then((r) => {
        if (controller.signal.aborted) return;
        if (r.status === 401 || r.status === 403) {
          calendarAdminSession.clear();
          setGate('signedOut');
        } else {
          setGate(r.ok ? 'ready' : 'failed');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setGate('failed');
      });
    return () => controller.abort();
  }, [session.version]);

  function logout() {
    if (hasAnyPrivateDraft() && !window.confirm('有未保存的修改，确定退出并丢弃吗？')) return;
    const token = calendarAdminSession.get();
    if (token) {
      void fetch('/api/v1/admin/logout', {
        method: 'POST',
        credentials: 'omit',
        headers: { Authorization: 'Bearer ' + token },
      }).catch(() => undefined);
    }
    calendarAdminSession.clear();
    setTab('overview');
    setGate('signedOut');
  }

  if (gate === 'checking') {
    return (
      <Card className="mx-auto max-w-xl py-6 shadow-xs">
        <CardContent className="px-6">
          <output className="block text-sm text-muted-foreground">正在验证站点管理员会话…</output>
        </CardContent>
      </Card>
    );
  }

  if (gate === 'failed') {
    return (
      <Card className="mx-auto max-w-xl border-destructive/40 py-6 shadow-xs" role="alert">
        <CardContent className="space-y-3 px-6">
          <h2 className="text-lg font-bold text-foreground">管理员服务暂时不可用</h2>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              返回设置
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={logout}>
              清除本次会话
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (gate === 'signedOut') {
    return <CalendarAdminAccess onClose={onClose} onReady={() => setGate('checking')} />;
  }

  return (
    <section
      className="mx-auto max-w-[1360px] space-y-5 rounded-2xl border border-border/80 bg-card/85 p-5 shadow-xs sm:p-6"
      aria-label="站点管理员后台"
      style={{
        backgroundImage:
          'radial-gradient(circle at 14% 0%, rgba(234, 241, 239, 0.72), transparent 46%), radial-gradient(circle at 88% 8%, rgba(36, 103, 95, 0.06), transparent 36%)',
      }}
    >
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1.5">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              if (!hasAnyPrivateDraft() || window.confirm('有未保存的修改，确定离开吗？')) {
                onClose();
              }
            }}
            className="-ml-2 text-muted-foreground hover:text-primary"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>返回我的设置</span>
          </Button>
          <div className="flex items-center gap-2.5">
            <h2 className="font-serif text-2xl font-bold text-foreground">站点管理</h2>
            <Badge variant="secondary" className="text-primary">
              后台
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            所有更改均在服务器授权执行；公开展示设置可直接保存到 D1，无需重新部署。
          </p>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={logout}>
          <LogOut className="size-3.5" aria-hidden="true" />
          <span>安全退出</span>
        </Button>
      </header>

      <nav
        className="flex flex-wrap gap-1 rounded-xl border border-border/85 bg-muted/70 p-1"
        aria-label="站点管理模块"
      >
        {(
          [
            ['overview', '管理概览'],
            ['settings', '展示与分类'],
            ['directory', '网站目录'],
            ['calendar', '国服活动'],
            ['gameData', '游戏数据'],
            ['recycle', '回收站与记录'],
            ['security', '账号与安全'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? 'page' : undefined}
            onClick={() => changeTab(id)}
            className={cn(
              'rounded-lg px-3 py-1.5 text-xs font-medium transition sm:text-sm',
              tab === id
                ? 'bg-card font-semibold text-primary shadow-2xs'
                : 'text-muted-foreground hover:bg-card/50 hover:text-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </nav>

      {tab === 'overview' && (
        <div className="space-y-5">
          <h3 className="text-base font-bold text-foreground">站点管理概览</h3>
          <OperationsPanel />
          <p className="text-xs text-muted-foreground">
            当前身份：唯一站点所有者（Owner）。公共内容管理与浏览器本地个人数据分开，管理员不会取得玩家的本地数据。
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                key: 'settings' as const,
                title: '网站设置',
                desc: '网站名称、全站公告与首页模块全局开关',
              },
              {
                key: 'directory' as const,
                title: '网站目录',
                desc: '新增、编辑、下架与恢复网站，直接同步后端',
              },
              {
                key: 'calendar' as const,
                title: '活动内容',
                desc: '新建、修订、隐藏及恢复活动；同步到公开日历',
              },
              {
                key: 'security' as const,
                title: '安全与会话',
                desc: '查看管理员安全说明并退出会话',
              },
            ].map((card) => (
              <button
                key={card.key}
                type="button"
                onClick={() => setTab(card.key)}
                className="flex flex-col gap-1.5 rounded-xl border border-border bg-card p-4 text-left transition hover:border-primary/40 hover:bg-secondary/35"
              >
                <strong className="text-sm font-semibold text-foreground">{card.title}</strong>
                <span className="text-xs leading-relaxed text-muted-foreground">{card.desc}</span>
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            需要修改程序代码、Cloudflare 密钥、数据库结构及安全策略的操作仍必须走受控发布流程。
          </p>
        </div>
      )}

      {tab === 'settings' && <SiteSettingsPanel />}
      {tab === 'recycle' && <RecyclePanel />}
      {tab === 'gameData' && <GameDataPanel />}
      {tab === 'directory' && <SiteDirectoryPanel />}
      {tab === 'calendar' && (
        <CalendarAdminPanel
          getToken={calendarAdminSession.get}
          onClose={() => setTab('overview')}
          onSaved={() => window.dispatchEvent(new Event('ff14hub:admin-calendar-changed'))}
        />
      )}

      {tab === 'security' && (
        <Card className="gap-3 py-5 shadow-none">
          <CardContent className="space-y-3 px-5 text-xs leading-relaxed text-muted-foreground">
            <h3 className="text-base font-bold text-foreground">管理员账号与安全</h3>
            <p>
              本站只有一个预先配置的管理员账号；网页不会提供注册、第二管理员创建或重新绑定 TOTP
              的入口。
            </p>
            <p>
              管理员登录需要独立密码 +
              动态验证码。令牌仅保存在当前网页的内存中，刷新页面后需要重新登录。
            </p>
            <p>
              请固定保管 Cloudflare 的 BOOTSTRAP_SECRET：它也是管理员 TOTP
              加密和密码验证所依赖的服务器密钥。
            </p>
            <div className="pt-1">
              <Button type="button" variant="outline" size="sm" onClick={logout}>
                退出管理后台
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
