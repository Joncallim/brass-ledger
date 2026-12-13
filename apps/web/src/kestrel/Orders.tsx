import { useEffect, useMemo, useState } from "react";
import {
  kestrelLabel, type KestrelDraftReview, type KestrelOrders, type KestrelSessionView, type V2CampaignWindow,
  type V2LatticeTarget, type V2TerminalRoute,
} from "@brass-ledger/shared";
import { api, CampaignRequestError } from "./api";
import { Banner, Icon, Overlay } from "./Primitives";
import { Briefing, Claim, Position, StandingOrders } from "./Reports";

type Command = Extract<V2CampaignWindow, { kind: "command" }>;
type Finale = Extract<V2CampaignWindow, { kind: "confrontation" }>;
type Issue = Command["issues"][number];
type Changes = Record<string, string>;
type Validation = { draft: KestrelOrders; review?: KestrelDraftReview; error?: string; stale?: boolean };

function useReview(id: string, draft: KestrelOrders | null) {
  const [validation, setValidation] = useState<Validation | null>(null);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!draft) return;
    const controller = new AbortController();
    const { signal } = controller;
    api.review(id, draft, signal).then(review => {
      if (!signal.aborted) setValidation({ draft, review });
    }).catch((error: unknown) => {
      if (!signal.aborted) setValidation({
        draft, error: error instanceof Error ? error.message : "Could not check these orders.",
        stale: error instanceof CampaignRequestError && error.code === "stale",
      });
    });
    return () => controller.abort();
  }, [id, draft, retry]);
  return {
    checked: validation?.draft === draft ? validation : null,
    checkAgain: () => { setValidation(null); setRetry(attempt => attempt + 1); },
  };
}

function chosen(issue: Issue, changes: Changes) {
  return issue.orders.find(order => order.id === (changes[issue.id] ?? issue.recommendedOrderId))!;
}

function Assignment({ issue, changes, limit, update }: {
  issue: Issue; changes: Changes; limit: number; update: (issue: Issue, id: string) => void;
}) {
  const selected = chosen(issue, changes);
  const personal = !!changes[issue.id];
  const capped = !personal && Object.keys(changes).length >= limit;
  const [expanded, setExpanded] = useState(false);
  const options = [...issue.orders].sort((a, b) =>
    Number(b.id === issue.recommendedOrderId) - Number(a.id === issue.recommendedOrderId));
  return <article className={"assignment" + (personal ? " changed" : "")}>
    <div className="assignment-row">
      <span className="officer"><Icon name={issue.officer} size={22}/></span>
      <div>
        <span className="eyebrow">{kestrelLabel(issue.officer)} <i/>{issue.title}</span>
        <h3>{selected.label}</h3>
        <span className="owner">{personal ? "Your order" : "Staff order"}</span>
      </div>
      <button type="button" className="edit" aria-expanded={expanded} aria-controls={issue.id}
        onClick={() => setExpanded(!expanded)} aria-label={(expanded ? "Close " : "Change ") + issue.title}>
        {expanded ? "Close" : "Change"}<Icon name="down" size={15}/>
      </button>
    </div>
    <div className="order-description">
      {!expanded && <p>{selected.terms.join(" ")}</p>}
      {!expanded && !personal && <p className="reason">{issue.reasons.join(" ")}</p>}
      {issue.dissent && <p className="flag"><Icon name="alert" size={16}/>{issue.dissent}</p>}
      {!expanded && personal && <button className="return" type="button" onClick={() => update(issue, issue.recommendedOrderId)}>
        <Icon name="undo" size={16}/>Return to staff
      </button>}
    </div>
    <div hidden={!expanded} id={issue.id} className="options">
      {capped && <p className="flag">Both changes are in use. Return another order to staff to change this one.</p>}
      <fieldset className="choice-list">
        <legend className="sr">{issue.title}</legend>
        {options.map(order => {
          const staff = order.id === issue.recommendedOrderId;
          return <label className="choice" key={order.id}>
            <input type="radio" name={issue.id} checked={selected.id === order.id}
              disabled={!staff && capped} onChange={() => update(issue, order.id)}/>
            <span>
              <strong>{order.label}</strong>
              <small>{staff ? "Staff order" : order.personal ? "Commander only · 1 change" : "1 change"}</small>
              <span>{order.terms.join(" ")}</span>
              {staff && <span className="reason">{issue.reasons.join(" ")}</span>}
            </span>
          </label>;
        })}
      </fieldset>
    </div>
  </article>;
}

function Questions({ current, target, setTarget }: {
  current: Command; target: V2LatticeTarget | null; setTarget: (value: V2LatticeTarget | null) => void;
}) {
  const collection = current.collection;
  if (!collection) return null;
  const { defaultTarget, targets, questions, previous } = collection;
  return <section className="questions">
    <div className="eyebrow"><Icon name="signal" size={17}/>Lattice · No order change required</div>
    <h2>Where should we look next?</h2>
    <p>Pick one question for turn {current.cycle + 1}. {previous && <>We’ve already studied {questions[previous].label.toLowerCase()}.</>}</p>
    <fieldset className="choice-list">
      <legend className="sr">Question for Lattice</legend>
      {targets.map(value => <label className="choice" key={value}>
        <input type="radio" name="question" checked={value === (target ?? defaultTarget)}
          onChange={() => setTarget(value === defaultTarget ? null : value)}/>
        <span>
          <strong>{questions[value].label}</strong>{value === defaultTarget && <small>Staff choice</small>}
          <span>{questions[value].purpose}</span>
        </span>
      </label>)}
    </fieldset>
  </section>;
}

function Responses({ current, route, setRoute }: {
  current: Finale; route: V2TerminalRoute | null; setRoute: (value: V2TerminalRoute) => void;
}) {
  return <section className="responses">
    <div className="eyebrow"><Icon name="operations" size={17}/>Final decision</div>
    <h2>{current.routes.length === 1 ? "Confirm the only remaining response" : "Choose your response"}</h2>
    <p>{current.routeContext.join(" ")}</p>
    <Claim current={current}/>
    <fieldset className="choice-list">
      <legend className="sr">Your final response</legend>
      {current.routes.map(option => <label className="choice" key={option}>
        <input type="radio" name="route" checked={option === route} onChange={() => setRoute(option)}/>
        <span><strong>{kestrelLabel(option)}</strong><span>{current.routeTerms[option]}</span></span>
      </label>)}
    </fieldset>
  </section>;
}

function ReviewSummary({ current, changes, target, route }: {
  current: V2CampaignWindow; changes: Changes; target: V2LatticeTarget | null; route: V2TerminalRoute | null;
}) {
  if (current.kind === "confrontation") return route && <>
    <h3>{kestrelLabel(route)}</h3><p>{current.routeTerms[route]}</p>
  </>;
  const { collection } = current;
  return <ul className="review-list">
    {current.issues.map(issue => <li key={issue.id}>
      <span className="eyebrow">{changes[issue.id] ? "You" : "Staff"}<i/>{issue.title}</span>
      <strong>{chosen(issue, changes).label}</strong>
    </li>)}
    {collection && <li><span className="eyebrow">{target ? "You" : "Staff"}<i/>Lattice · Free</span>
      <strong>{collection.questions[target ?? collection.defaultTarget].label}</strong></li>}
  </ul>;
}

type Props = {
  view: KestrelSessionView; busy: boolean; error: string | null;
  submit: (draft: KestrelOrders) => void; refresh: () => void; clearError: () => void;
};

export function Orders({ view, busy, error, submit, refresh, clearError }: Props) {
  const current = view.play.windows.at(-1)!;
  const [changes, setChanges] = useState<Changes>({});
  const [target, setTarget] = useState<V2LatticeTarget | null>(null);
  const [route, setRoute] = useState<V2TerminalRoute | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const count = Object.keys(changes).length;
  const draft = useMemo<KestrelOrders | null>(() => {
    const expectedRevision = current.revision;
    if (current.kind === "confrontation") return route ? { expectedRevision, cycle: 6, route } : null;
    return {
      cycle: current.cycle, expectedRevision, latticeTargetOverride: target,
      dispositions: current.issues.map(({ id }) => changes[id]
        ? { issueId: id, kind: "intervene", orderId: changes[id] }
        : { issueId: id, kind: "delegate" }),
    };
  }, [current, changes, route, target]);

  const { checked, checkAgain } = useReview(view.id, draft);
  const review = checked?.review;
  const valid = review?.valid && !!draft;
  const problem = checked?.error ?? (review && !review.valid ? review.message : null);
  const update = (issue: Issue, orderId: string) => {
    clearError();
    const next = { ...changes };
    if (issue.recommendedOrderId === orderId) delete next[issue.id];
    else next[issue.id] = orderId;
    setChanges(next);
  };
  const command = current.kind === "command";
  return <>
    <Banner turn={current.cycle} label={command ? "Command" : "Crisis"} title={current.title}
      mood={!command || current.brief.warning.state === "usable" ? "warning" : "normal"}>{current.situation}</Banner>
    <div className="wrap command-grid">
      <aside className="intel">
        <button type="button" className="jump" onClick={() => {
          const agenda = document.getElementById("agenda")!;
          agenda.focus({ preventScroll: true });
          agenda.scrollIntoView({ block: "start" });
        }}>{command ? "Go to orders" : "Go to responses"}<Icon name="down" size={16}/></button>
        <Briefing brief={current.brief}/>
        <div className="context">
          <Position position={current.position}/>
          <details className="more">
            <summary>Your standing orders<Icon name="down" size={16}/></summary>
            <StandingOrders intent={current.standingIntent}/>
          </details>
        </div>
      </aside>
      <div id="agenda" tabIndex={-1} className="agenda">
        {command ? <>
          <div className="section-title"><h2>Orders for this turn</h2><span>{current.issues.length} decisions</span></div>
          <p className="hint">Staff will carry out these orders. You can change up to two before issuing them.</p>
          {current.issues.map(issue => <div key={issue.id}>
            {issue.id === "c5-attribution" && <Claim current={current}/>}
            <Assignment issue={issue} changes={changes} limit={current.attention} update={update}/>
          </div>)}
          <Questions current={current} target={target} setTarget={setTarget}/>
        </> : <Responses current={current} route={route} setRoute={setRoute}/>}
      </div>
    </div>
    <footer className="action-bar">
      <div className="wrap">
        <div aria-live="polite" className="review-status" role="status">
          {problem ? <div className="flag"><Icon name="alert" size={17}/>{problem}</div> :
            !command ? route ? kestrelLabel(route) : "Select a response" :
            <><div className="capacity"><i className={count >= 1 ? "spent" : ""}/><i className={count >= 2 ? "spent" : ""}/></div>
              <span>{count} of {current.attention} changes used</span>
              {review?.valid && review.notices.length > 0 && <span className="notice-count"><Icon name="alert" size={16}/>{review.notices.length} {review.notices.length === 1 ? "notice" : "notices"}</span>}</>}
        </div>
        {checked?.error ?
          <button type="button" className="secondary" disabled={busy} onClick={checked.stale ? refresh : checkAgain}>
            {checked.stale ? "Refresh briefing" : "Try again"}
          </button> :
          <button type="button" className="primary" disabled={busy || !valid} onClick={() => setReviewing(true)}>
            {command ? "Review orders" : "Review response"} <Icon name="next"/>
          </button>}
      </div>
    </footer>
    {reviewing && review?.valid && draft && <Overlay title={command ? "Review orders" : "Review response"}
      close={() => { if (!busy) { setReviewing(false); clearError(); } }}>
      <p className="eyebrow">Turn {current.cycle}{command && " · " + count + " of 2 changes used"}</p>
      <ReviewSummary current={current} changes={changes} target={target} route={route}/>
      {review.notices.map(line => <p className="flag" key={line}><Icon name="alert" size={18}/>{line}</p>)}
      {error && <p className="flag" role="alert">{error}</p>}
      <p className="source">This decision will be saved and cannot be undone.</p>
      <div className="actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => { setReviewing(false); clearError(); }}>Edit</button>
        <button type="button" className="primary" disabled={busy} onClick={() => submit(draft)}>
          {busy ? "Saving…" : command ? "Issue orders" : "Commit response"}<Icon name="check"/>
        </button>
      </div>
    </Overlay>}
  </>;
}
