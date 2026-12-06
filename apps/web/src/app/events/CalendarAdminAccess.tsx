/** 全站唯一 owner 登录：只接受现有管理员的密码 + 6 位 TOTP，不提供注册或密钥绑定。 */
import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { calendarAdminSession } from './calendar-admin-session';

export function CalendarAdminAccess({
  onReady,
  onClose,
}: {
  readonly onReady: () => void;
  readonly onClose: () => void;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(form: HTMLFormElement) {
    const fields = new FormData(form);
    const field = (name: string): string => {
      const value = fields.get(name);
      return typeof value === 'string' ? value : '';
    };
    const username = field('username').trim();
    const password = field('password');
    const code = field('code').trim();
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/api/v1/admin/login', {
        method: 'POST',
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, code }),
      });
      if (!res.ok) {
        if (res.status === 429) throw new Error('登录过于频繁，请稍后再试');
        if (res.status >= 500) throw new Error('管理员认证服务暂时异常');
        throw new Error('账号、密码或动态验证码不正确');
      }
      const data = (await res.json()) as { token: string };
      if (!/^ffh_admin_[0-9a-f]{64}$/.test(data.token)) throw new Error('会话响应格式异常');
      calendarAdminSession.set(data.token);
      form.reset();
      onReady();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '登录失败');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mx-auto max-w-md py-5 shadow-xs" aria-label="站点管理员身份认证">
      <CardHeader className="space-y-2 px-6 pb-0">
        <Button type="button" variant="ghost" size="xs" onClick={onClose} className="-ml-2 w-fit">
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>返回设置</span>
        </Button>
        <h2 className="font-serif text-xl font-bold text-foreground">站点管理员登录</h2>
        <p className="text-xs text-muted-foreground">
          仅现有站点管理员可以登录。账号密码与 30 秒动态验证码共同验证；不开放新管理员注册。
        </p>
      </CardHeader>

      <CardContent className="space-y-4 px-6">
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(event.currentTarget);
          }}
        >
          <label className="grid gap-1 text-xs text-muted-foreground">
            <span>管理员账号</span>
            <Input
              name="username"
              type="text"
              autoComplete="username"
              required
              minLength={3}
              maxLength={40}
              pattern="[A-Za-z0-9._-]+"
            />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            <span>管理员密码</span>
            <Input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              minLength={14}
              maxLength={128}
            />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            <span>身份验证器（TOTP）</span>
            <Input
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              placeholder="6 位动态验证码"
            />
          </label>
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? '正在验证…' : '安全登录'}
          </Button>
        </form>

        {message && (
          <output className="block rounded-lg border border-border bg-muted/60 px-3 py-2 text-xs text-foreground">
            {message}
          </output>
        )}
      </CardContent>
    </Card>
  );
}
