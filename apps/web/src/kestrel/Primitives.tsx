import { useLayoutEffect, useId, useRef, type ReactNode } from "react";
import type { V2CampaignWindow } from "@brass-ledger/shared";

const icons = {
  next: <path d="M3 12h17m-7-7 7 7-7 7"/>,
  back: <path d="M21 12H4m7-7-7 7 7 7"/>,
  archive: <><path d="M5 8v12h14V8M3 4h18v4H3zM10 12h4"/></>,
  close: <path d="m5 5 14 14M19 5 5 19"/>,
  down: <path d="m6 9 6 6 6-6"/>,
  check: <path d="m4 13 5 5L20 6"/>,
  save: <path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/>,
  upload: <path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5"/>,
  log: <><rect x="5" y="3" width="15" height="18" rx="1.5"/><path d="M9 3v18m3-13h5m-5 4h5"/></>,
  operations: <><path d="m12 3 9 17-9-5-9 5zM12 3v12"/></>,
  political: <><path d="m3 9 9-6 9 6H3ZM6 12v5m4-5v5m4-5v5m4-5v5M3 20h18"/></>,
  intelligence: <><path d="M2 12C8 3 16 3 22 12 16 21 8 21 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
  signal: <><circle cx="12" cy="12" r="1.5"/><path d="M8 7a6 6 0 0 0 0 10m8-10a6 6 0 0 1 0 10M5 4a10 10 0 0 0 0 16m14-16a10 10 0 0 1 0 16"/></>,
  time: <><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 3"/></>,
  undo: <path d="M4 9h10a5 5 0 0 1 0 10H8m1-5L4 9l5-5"/>,
  menu: <path d="M4 6h16M4 12h16M4 18h16"/>,
  edit: <><path d="m4 16 12-12 4 4L8 20H4zM13 7l4 4"/></>,
  info: <><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.5"/></>,
  alert: <><path d="M12 3 2 20h20ZM12 9v4m0 3v.5"/></>,
  home: <path d="m3 11 9-8 9 8m-15-2v12h12V9"/>,
  compass: <><circle cx="12" cy="12" r="9"/><path d="m16.5 7.5-3 6-6 3 3-6Z"/></>,
};
export function Icon({ name, size = 19 }: { name: keyof typeof icons; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{icons[name]}</svg>;
}

export function Banner({ turn, label, title, children, mood = "normal" }: {
  turn?: number; label: string; title: string; children?: ReactNode; mood?: "normal" | "warning" | "quiet" | "final";
}) {
  return <header className={`banner ${mood}`}>
    <div className="wrap">
      <div className="overline">{turn && <>Turn {String(turn).padStart(2, "0")}<i/></>}{label}</div>
      <h1>{title}</h1>
      {children && <p>{children}</p>}
    </div>
  </header>;
}

export function Overlay({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} aria-labelledby={id} onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === ref.current) close(); }}>
    <div className="overlay-content">
      <div className="overlay-header"><h2 id={id}>{title}</h2><button type="button" aria-label="Close" className="icon-button" onClick={close}><Icon name="close"/></button></div>
      <div className="overlay-body">{children}</div>
    </div>
  </dialog>;
}

export function Progress({ current, done }: { current: V2CampaignWindow; done: boolean }) {
  return <div className="progress" aria-label={done ? "Campaign complete" : `Turn ${current.cycle} of 6`}>
    <span>{done ? "Complete" : `Turn ${current.cycle} / 6`}</span>
    <div aria-hidden="true">{[1,2,3,4,5,6].map((turn) => <i key={turn} className={turn < current.cycle || done ? "done" : turn === current.cycle ? "now" : ""}/>)}</div>
  </div>;
}
