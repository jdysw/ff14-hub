/**
 * PWA 状态条（HUB-012 / ADR-0004 D10）——离线提示与「安全更新」入口。
 */
import { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { hasAnyPrivateDraft } from './draft-registry';
import { resolveOfflineState, resolveUpdatePromptState } from './install-state';
import {
  getServiceWorkerHandle,
  observeOfflineState,
  subscribeServiceWorkerHandle,
} from './register-service-worker';

/** 读取在线标志；探测不到时按「在线」处理（宁可不显示，也不谎报离线）。 */
function readOnlineFlag(): boolean {
  const nav = (globalThis as { readonly navigator?: { readonly onLine?: unknown } }).navigator;
  return typeof nav?.onLine === 'boolean' ? nav.onLine : true;
}

export function PwaStatusBar({ localMode = false }: { localMode?: boolean } = {}) {
  const [offlineState, setOfflineState] = useState(() =>
    resolveOfflineState({ online: readOnlineFlag(), hasPrivateDraft: false }),
  );
  const [updateReady, setUpdateReady] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    return observeOfflineState({
      hasPrivateDraft: hasAnyPrivateDraft,
      onChange: (state) => {
        setOfflineState(state);
      },
    });
  }, []);

  useEffect(() => {
    let unsubscribe: (() => void) | null = null;
    const unsubscribeHandle = subscribeServiceWorkerHandle((handle) => {
      unsubscribe?.();
      unsubscribe = handle.subscribe((snapshot) => {
        setUpdateReady(snapshot.updateReady);
      });
    });
    return () => {
      unsubscribeHandle();
      unsubscribe?.();
    };
  }, []);

  const draftNow = hasAnyPrivateDraft();
  const prompt = resolveUpdatePromptState({ updateReady, hasPrivateDraft: draftNow });

  async function handleUpdate(): Promise<void> {
    const handle = getServiceWorkerHandle();
    if (handle === null) {
      setNotice('Service Worker 尚未就绪，暂时无法更新。');
      return;
    }
    const result = await handle.applyPendingUpdate({ hasPrivateDraft: hasAnyPrivateDraft() });
    if (result === 'blocked_by_draft') {
      setNotice('你有未保存的草稿：已暂缓更新。保存或放弃草稿后可以再点「立即更新」。');
      return;
    }
    if (result === 'activated') {
      setNotice('新版本已激活。刷新页面即可使用；此前的草稿已保存，不会被丢弃。');
      return;
    }
    setNotice('当前没有待激活的更新（可能已被激活或已失效）。');
  }

  const showOffline = offlineState.offline;
  if (!showOffline && !prompt.visible && notice === null) {
    return null;
  }

  return (
    <section
      className="mx-auto flex w-full max-w-[1320px] flex-col gap-2 px-4 pt-3 sm:px-8"
      aria-label="PWA 状态"
      data-testid="pwa-status"
    >
      {showOffline ? (
        <div
          className="flex flex-wrap items-start gap-2.5 rounded-lg border border-border border-l-4 border-l-[var(--status-warn-fg)] bg-[var(--status-warn-bg)] px-3.5 py-2.5 text-sm text-[var(--status-warn-fg)]"
          aria-live="polite"
          aria-atomic="true"
          data-testid="offline-notice"
        >
          <WifiOff className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="font-medium">
              {localMode ? '当前离线，钓获、收藏和个人设置仍可保存在本机。' : offlineState.message}
            </p>
            <p className="text-xs opacity-90">
              {localMode ? '公开活动与目录可能无法更新；恢复网络后可重新读取。' : offlineState.detail}
            </p>
          </div>
        </div>
      ) : null}

      {prompt.visible ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border border-l-4 border-l-primary bg-secondary/75 px-3.5 py-2.5 text-sm text-foreground"
          aria-live="polite"
          aria-atomic="true"
          data-testid="update-notice"
        >
          <div className="space-y-0.5">
            <p className="font-medium">{prompt.message}</p>
            <p className="text-xs text-muted-foreground">{prompt.detail}</p>
          </div>
          <Button type="button" size="sm" onClick={() => void handleUpdate()}>
            <RefreshCw className="size-3.5" aria-hidden="true" />
            立即更新
          </Button>
        </div>
      ) : null}

      {notice !== null ? (
        <output
          className="block rounded-lg border border-border bg-card px-3.5 py-2 text-xs text-foreground shadow-xs"
          data-testid="pwa-notice"
        >
          {notice}
        </output>
      ) : null}
    </section>
  );
}
