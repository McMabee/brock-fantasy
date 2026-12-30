import {
  createContext,
  useContext,
  useMemo,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { createPortal } from 'react-dom';

const DockContext = createContext<{
  host: HTMLDivElement | null;
  setHost: Dispatch<SetStateAction<HTMLDivElement | null>>;
} | null>(null);

export function ActionDockProvider({ children }: { children: ReactNode }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const value = useMemo(() => ({ host, setHost }), [host]);
  return <DockContext value={value}>{children}</DockContext>;
}

export function ActionDockHost() {
  const dock = useContext(DockContext);
  return (
    <div ref={dock?.setHost} className="bf-action-dock" role="region" aria-label="Roster actions" />
  );
}

// - Reserve the action row outside scrolling content so it cannot cover focused fields
export function ActionDock({ children }: { children: ReactNode }) {
  const dock = useContext(DockContext);
  return dock?.host
    ? createPortal(<div className="bf-action-dock-content">{children}</div>, dock.host)
    : dock
      ? null
      : children;
}
