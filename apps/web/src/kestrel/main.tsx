import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { kestrelLabel, type KestrelBriefing, type KestrelOrders, type KestrelSessionView, type V2StandingIntent } from "@brass-ledger/shared";
import { api, bookmarks, CampaignRequestError, currentTab, remember, rememberTab, type Screen } from "./api";
import { Cover, Debrief, Direction, Outcome, Reveal } from "./Campaign";
import { Orders } from "./Orders";
import { Icon, Overlay, Progress } from "./Primitives";
import { Log } from "./Reports";
import "./kestrel.css";

const errorText = (error: unknown) => error instanceof Error ? error.message : "The campaign could not be opened.";
const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function Records({ busy, resume, load }: { busy: boolean; resume: (id: string) => void; load: (file: File) => void }) {
  const saved = bookmarks();
  const upload = useRef<HTMLInputElement>(null);
  return <>
    <p>Return to a campaign saved on this computer, or open a completed replay from this alpha.</p>
    <input hidden type="file" ref={upload} accept=".json,application/json" aria-label="Choose replay"
      onChange={event => {
        const file = event.currentTarget.files?.[0];
        if (file) load(file);
        event.currentTarget.value = "";
      }}/>
    <button type="button" className="secondary" disabled={busy} onClick={() => upload.current?.click()}>
      <Icon name="upload"/>Open replay file
    </button>
    <div className="saves">
      {!saved.length && <p className="source">No local campaigns yet.</p>}
      {saved.map(row => <button type="button" className="saved" key={row.id} onClick={() => resume(row.id)} disabled={busy}>
        <span>
          <small className="eyebrow">{row.finished ? "Complete" : "Turn " + row.turn} <i/>{date.format(row.time)}</small>
          <span>{row.title}</span>
        </span><Icon name="next"/>
      </button>)}
    </div>
  </>;
}

function App() {
  const [tab] = useState(currentTab);
  const [screen, setScreen] = useState<Screen>("cover");
  const [briefing, setBriefing] = useState<KestrelBriefing | null>(null);
  const [view, setView] = useState<KestrelSessionView | null>(null);
  const [overlay, setOverlay] = useState<"records" | "log" | "leave" | null>(null);
  const [busy, setBusy] = useState(!!tab);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState(bookmarks);
  const [temporary, setTemporary] = useState(false);
  const guard = useRef(false);
  const active = saved.find(row => !row.finished);
  // A saved turn already contains the next briefing. The result still
  // belongs to the orders the player just issued.
  const current = view?.play.windows.at(screen === "reveal" ? -2 : -1);
  const main = useRef<HTMLElement>(null);

  function show(next: Screen, campaign: KestrelSessionView | null = null) {
    setScreen(next);
    setOverlay(null);
    setError(null);
    setNotice(null);
    setView(campaign);
    rememberTab(campaign, next);
    if (campaign) {
      const { debrief, windows } = campaign.play;
      setTemporary(!remember(campaign, debrief ? kestrelLabel(debrief.outcome.classification) : windows.at(-1)!.title));
      setSaved(bookmarks());
    }
  }

  async function run(task: () => Promise<void>) {
    if (guard.current) return;
    guard.current = true;
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (failure) {
      if (failure instanceof CampaignRequestError && failure.code === "stale" && view) {
        try {
          const updated = await api.resume(view.id);
          show(updated.play.debrief ? "outcome" : "orders", updated);
          setNotice("This campaign advanced in another window. Your draft was discarded. Here is the latest record.");
        } catch (refreshError) { setError(errorText(refreshError)); }
      } else setError(errorText(failure));
    } finally {
      guard.current = false;
      setBusy(false);
    }
  }

  function resume(id: string, restore?: NonNullable<ReturnType<typeof currentTab>>) {
    void run(async () => {
      const updated = await api.resume(id);
      const same = restore && restore.revision === updated.play.revision;
      const next = updated.play.debrief
        ? same && restore.screen === "debrief" ? "debrief" : "outcome"
        : same && restore.screen === "reveal" && updated.play.consequences.length ? "reveal" : "orders";
      show(next, updated);
      if (restore && !same) setNotice("Another window advanced this campaign. Here is the latest record.");
    });
  }

  useEffect(() => {
    if (tab) resume(tab.id, tab);
    function sync() { setSaved(bookmarks()); }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);

  useEffect(() => {
    document.title = screen === "cover" ? "Kestrel Strait · Brass Ledger" :
      (screen === "direction" ? "Your standing orders" : screen === "orders" ? current?.title
        : screen === "reveal" ? "After turn " + current?.cycle : kestrelLabel(screen)) + " · Kestrel Strait";
    if (screen !== "cover") main.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [screen, view]);

  function open() {
    void run(async () => {
      if (!briefing) setBriefing(await api.briefing());
      show("direction");
    });
  }
  const start = (intent: V2StandingIntent) => void run(async () => show("orders", await api.start(intent)));
  function issue(draft: KestrelOrders) {
    if (!view) return;
    const id = view.id;
    void run(async () => {
      let next: KestrelSessionView;
      try {
        next = await api.issue(id, draft);
      } catch (failure) {
        if (!(failure instanceof CampaignRequestError) || !["offline", "unavailable"].includes(failure.code)) throw failure;
        // The order may have been saved before the reply was interrupted.
        // Read the record once, without resending the command or assuming who issued it.
        const saved = await api.resume(id).catch(() => null);
        if (saved && saved.play.revision > draft.expectedRevision) {
          show(saved.play.debrief ? "outcome" : "reveal", saved);
          setNotice("The connection dropped and this campaign advanced. Check the saved decision before continuing.");
          return;
        }
        throw new Error("We couldn’t confirm this decision. Check the connection and try again. You can’t issue the same turn twice.");
      }
      show(next.play.debrief ? "outcome" : "reveal", next);
    });
  }
  const close = () => { if (!busy) { setOverlay(null); setError(null); } };
  const home = () => show("cover");
  const menu = () => screen === "orders" || screen === "direction" ? setOverlay("leave") : home();
  const alert = error && <p role="alert" className="error">{error}</p>;
  return <div className={"screen " + screen}>
    <a href="#main" className="skip">Skip to campaign</a>
    <header className="mast">
      <div className="wrap">
        <div className="brand"><img src="/kestrel/compass.svg" width="36" height="36" alt=""/><span>Brass Ledger</span></div>
        {current && <Progress current={current} done={!!view?.play.debrief}/>}
        <nav>
          {view && <button type="button" disabled={busy} onClick={() => setOverlay("log")} className="text-button">
            <Icon name="log" size={18}/><span>Campaign log</span></button>}
          {screen === "cover" ?
            <button type="button" disabled={busy} onClick={() => { setError(null); setOverlay("records"); }} className="text-button">
              <Icon name="archive" size={18}/>Campaigns & replays</button> :
            <button type="button" disabled={busy} onClick={menu} className="text-button" aria-label="Main menu">
              <Icon name="menu" size={20}/><span>Menu</span></button>}
        </nav>
      </div>
    </header>
    <main id="main" ref={main} tabIndex={-1}>
      {error && !overlay && <div className="wrap error-wrap">{alert}</div>}
      {notice && <div role="status" className="wrap page-notice">{notice}
        <button className="icon-button" type="button" aria-label="Dismiss" onClick={() => setNotice(null)}><Icon name="close"/></button>
      </div>}
      {view && temporary && <p role="status" className="wrap page-notice">Browser storage is unavailable. Keep this tab open to finish your campaign.</p>}
      {screen === "cover" && <Cover active={active} open={open} resume={() => active && resume(active.id)} busy={busy}/>}
      {screen === "direction" && briefing && <Direction briefing={briefing} start={start} back={home} busy={busy}/>}
      {screen === "orders" && view && <Orders view={view} key={view.id + "-" + view.play.revision} busy={busy} error={error}
        clearError={() => setError(null)} refresh={() => resume(view.id)}
        submit={issue}/>}
      {screen === "reveal" && view && <Reveal play={view.play} advance={() => show("orders", view)}/>}
      {screen === "outcome" && view && <Outcome view={view} advance={() => show("debrief", view)}/>}
      {screen === "debrief" && view && <Debrief view={view} back={() => show("outcome", view)} restart={open}/>}
    </main>
    {overlay === "records" && <Overlay title="Campaigns & replays" close={close}>
      {alert}
      <Records busy={busy} resume={resume} load={file => void run(async () => show("debrief", await api.replay(file)))}/>
    </Overlay>}
    {overlay === "log" && view && <Overlay title="Campaign log" close={close}><Log play={view.play}/></Overlay>}
    {overlay === "leave" && <Overlay title="Return to the menu?" close={close}>
      <p>{view ? temporary ? "This browser cannot save a link back to your campaign. Leaving now may prevent you from returning."
        : "Issued orders are saved. Any changes in this draft will be lost." : "Your standing orders have not been saved."}</p>
      <div className="actions">
        <button type="button" className="secondary" onClick={close}>Stay</button>
        <button type="button" className="primary" onClick={home}>Return to menu</button>
      </div>
    </Overlay>}
  </div>;
}

createRoot(document.getElementById("root")!).render(<App/>);
