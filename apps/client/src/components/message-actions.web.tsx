import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { useThemeColors } from '@/providers/theme-provider';
import type { MessageActionsProps } from './message-actions';

export function MessageActions({ label, onAction }: MessageActionsProps) {
  const colors = useThemeColors();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const focusLast = useRef(false);
  const [open, setOpen] = useState(false);
  const items = () => [
    ...(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []),
  ];
  const close = (restoreFocus = false) => {
    menu.current?.hidePopover();
    if (restoreFocus) trigger.current?.focus();
  };
  const place = useCallback(() => {
    const box = trigger.current?.getBoundingClientRect();
    if (!box || !menu.current) return;
    const height = menu.current.offsetHeight;
    menu.current.style.top = `${
      box.bottom + height + 4 <= window.innerHeight - 8
        ? box.bottom + 4
        : Math.max(8, box.top - height - 4)
    }px`;
    menu.current.style.left = `${Math.max(
      8,
      Math.min(
        box.right - menu.current.offsetWidth,
        window.innerWidth - menu.current.offsetWidth - 8,
      ),
    )}px`;
  }, []);
  const prepare = () => {
    if (!menu.current) return;
    // - Measure the closed popover so its first frame is anchored to the message
    menu.current.style.display = 'block';
    place();
    menu.current.style.removeProperty('display');
  };
  useEffect(() => {
    if (!open) return;
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [open, place]);
  const itemStyle: CSSProperties = {
    display: 'block',
    width: '100%',
    minHeight: 44,
    padding: '10px 12px',
    border: 0,
    borderRadius: 4,
    background: 'transparent',
    color: colors.text,
    font: '600 14px/20px Inter, sans-serif',
    textAlign: 'left',
    cursor: 'pointer',
  };
  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
        onClick={() => {
          focusLast.current = false;
          if (!menu.current?.matches(':popover-open')) prepare();
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
          event.preventDefault();
          focusLast.current = event.key === 'ArrowUp';
          if (menu.current?.matches(':popover-open')) {
            const options = items();
            options[focusLast.current ? options.length - 1 : 0]?.focus();
          } else {
            prepare();
            menu.current?.showPopover();
          }
        }}
        style={{
          width: 44,
          minWidth: 44,
          height: 44,
          padding: 0,
          border: 0,
          borderRadius: 4,
          background: 'transparent',
          color: colors.muted,
          fontSize: 24,
          lineHeight: '44px',
          cursor: 'pointer',
        }}
      >
        <span aria-hidden="true">⋯</span>
      </button>
      {/* - Native popovers provide top-layer placement and outside-click dismissal */}
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        aria-label={label}
        onToggle={(event) => {
          const visible = event.newState === 'open';
          setOpen(visible);
          if (visible) {
            const options = items();
            options[focusLast.current ? options.length - 1 : 0]?.focus({ preventScroll: true });
          }
        }}
        onKeyDown={(event) => {
          const options = items();
          const index = options.indexOf(document.activeElement as HTMLButtonElement);
          const target =
            event.key === 'Home'
              ? 0
              : event.key === 'End'
                ? options.length - 1
                : event.key === 'ArrowDown'
                  ? (index + 1) % options.length
                  : event.key === 'ArrowUp'
                    ? (index - 1 + options.length) % options.length
                    : null;
          if (target !== null) {
            event.preventDefault();
            options[target]?.focus();
          } else if (event.key === 'Escape') {
            event.preventDefault();
            close(true);
          } else if (event.key === 'Tab') close();
        }}
        style={{
          position: 'fixed',
          inset: 'auto',
          margin: 0,
          width: 160,
          padding: 4,
          border: `1px solid ${colors.border}`,
          borderRadius: 8,
          background: colors.panel,
          color: colors.text,
        }}
      >
        {(['report', 'mute'] as const).map((action) => (
          <button
            key={action}
            type="button"
            role="menuitem"
            tabIndex={-1}
            style={itemStyle}
            onClick={() => {
              close(true);
              onAction(action);
            }}
          >
            {action === 'report' ? 'Report' : 'Mute'}
          </button>
        ))}
      </div>
    </>
  );
}
