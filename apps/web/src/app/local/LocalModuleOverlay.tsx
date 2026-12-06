import { useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export interface ModuleOrigin {
  readonly rect: Pick<DOMRect, 'top' | 'left' | 'width' | 'height'>;
  readonly returnFocus: HTMLElement | null;
  readonly element?: HTMLElement;
}

interface LocalModuleOverlayProps {
  readonly title: string;
  readonly origin: ModuleOrigin;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

/**
 * 所有首页模块统一使用同一个 shadcn Dialog 展开层：
 * Esc、点击遮罩或关闭按钮均可收起，并在关闭后恢复触发控件焦点。
 */
export function LocalModuleOverlay({
  title,
  origin,
  onClose,
  children,
}: LocalModuleOverlayProps) {
  const originRef = useRef(origin);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          if (originRef.current.returnFocus?.isConnected) {
            event.preventDefault();
            originRef.current.returnFocus.focus({ preventScroll: true });
          }
        }}
        className="flex max-h-[90vh] w-[min(1120px,calc(100vw-1.5rem))] max-w-none flex-col gap-0 overflow-hidden rounded-2xl border-border/90 bg-card p-0 shadow-2xl sm:max-w-[1120px]"
      >
        <DialogHeader className="flex flex-row items-center justify-between gap-4 border-b border-border bg-muted/35 px-5 py-3.5 text-left sm:px-6">
          <DialogTitle className="font-serif text-xl font-bold tracking-tight text-foreground">
            {title}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {title}完整工作视图，可按 Esc 或点击收起返回首页
          </DialogDescription>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            aria-label={`收起${title}完整页面`}
            title="收起并返回首页"
            className="shrink-0 rounded-full bg-card"
          >
            <X className="size-3.5" aria-hidden="true" />
            <span>收起</span>
          </Button>
        </DialogHeader>
        <div className="hub-scroll min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
