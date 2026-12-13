import { useState } from "react";
import {
  kestrelLabel, v2StandingIntentSchema, type KestrelBriefing, type KestrelPlay, type KestrelSessionView,
  type V2StandingIntent,
} from "@brass-ledger/shared";
import { api, type Bookmark } from "./api";
import { Banner, Icon } from "./Primitives";
import { Briefing, Claim, Position, RecordEntry } from "./Reports";

type CoverProps = { active?: Bookmark; open: () => void; resume: () => void; busy: boolean };

export function Cover({ active, open, resume, busy }: CoverProps) {
  return <div className="cover wrap">
    <div className="cover-copy">
      <div className="overline"><span className="line"/>Coalition command</div>
      <h1>Kestrel <em>Strait</em></h1>
      <p>Hold the relay. Keep your ally. Across six turns, work out what Ravellan wants before the crisis breaks.</p>
      <div className="cover-actions">
        <button type="button" disabled={busy} className="primary" onClick={active ? resume : open}>
          {active ? "Continue · Turn " + active.turn : "Begin campaign"} <Icon name="next" size={21}/>
        </button>
        {active && <button type="button" className="cover-secondary" disabled={busy} onClick={open}>New campaign</button>}
      </div>
    </div>
    <footer><span><Icon name="compass" size={16}/> Kestrel Strait <i/> Six turns</span><span>Playable alpha</span></footer>
  </div>;
}

export function Direction({ briefing, start, busy, back }: {
  briefing: KestrelBriefing; start: (direction: V2StandingIntent) => void; busy: boolean; back: () => void;
}) {
  const [answers, setAnswers] = useState<Partial<V2StandingIntent>>({});
  const intent = v2StandingIntentSchema.safeParse(answers);
  const fields = Object.keys(briefing.direction) as (keyof V2StandingIntent)[];
  return <>
    <Banner label="Mission briefing" title="Your standing orders">{briefing.mission}</Banner>
    <form onSubmit={event => { event.preventDefault(); if (intent.success && !busy) start(intent.data); }}>
      <div className="wrap direction">
        <div className="dispatch">
          <span className="eyebrow"><Icon name="log" size={17}/>From headquarters</span>
          <p>{briefing.situation}</p>
          <p>{briefing.command}</p>
          <p className="source">Orders save automatically when issued. Unissued drafts are temporary.</p>
        </div>
        <div className="directions">
          {fields.map((field, index) => {
            const group = briefing.direction[field];
            return <fieldset key={field}>
              <legend><span>0{index + 1}</span>{group.question}</legend>
              <div>{Object.entries(group.answers).map(([value, label]) =>
                <label className="choice" key={value}>
                  <input type="radio" name={field} value={value} checked={answers[field] === value}
                    onChange={() => setAnswers(prev => ({ ...prev, [field]: value }))}/>
                  <span>{label}</span>
                </label>)}</div>
            </fieldset>;
          })}
        </div>
      </div>
      <footer className="action-bar">
        <div className="wrap">
          <button type="button" className="text-button" onClick={back} disabled={busy}><Icon name="back"/>Back</button>
          <div className="actions">
            <span role="status">{Object.keys(answers).length} / 4 chosen</span>
            <button type="submit" className="primary" disabled={!intent.success || busy}>
              {busy ? "Opening…" : "Take command"}<Icon name="next"/>
            </button>
          </div>
        </div>
      </footer>
    </form>
  </>;
}

export function Reveal({ play, advance }: { play: KestrelPlay; advance: () => void }) {
  const beat = play.consequences.at(-1)!;
  const current = play.windows.at(-1)!;
  // Keep the headline and up to four consequences in view. Preserve the
  // remaining detail here and the complete, ordered record in the log.
  const more = beat.changes.slice(4);
  return <>
    <Banner turn={beat.cycle} label="After orders" mood="quiet" title={play.windows[beat.cycle - 1].title}/>
    <div className="wrap spread">
      <section className="account">
        <div className="eyebrow"><Icon name="check" size={18}/> Orders carried out</div>
        <h2>{beat.headline}</h2>
        <div className="changes">{beat.changes.slice(0, 4).map((change, index) => <p key={index}>{change}</p>)}</div>
        {more.length > 0 && <details className="more">
          <summary>Other changes ({more.length})<Icon name="down" size={16}/></summary>
          <div className="changes">{more.map((change, index) => <p key={index}>{change}</p>)}</div>
        </details>}
        <details className="more">
          <summary>Orders issued <Icon name="down" size={16}/></summary>
          <ul className="order-list">{beat.orders.map(order => <li key={order}>{order}</li>)}</ul>
        </details>
        <div className="next-watch"><span className="eyebrow">Ahead · Turn {current.cycle}</span><p>{beat.next}</p></div>
      </section>
      <aside>
        <Briefing brief={current.brief}/>
        <Claim current={current}/>
      </aside>
    </div>
    <footer className="action-bar">
      <div className="wrap">
        <span className="save-info"><Icon name="check" size={17}/>Turn {beat.cycle} saved</span>
        <button type="button" className="primary" onClick={advance}>{beat.advance} <Icon name="next"/></button>
      </div>
    </footer>
  </>;
}

function Download({ id }: { id: string }) {
  return <a href={api.export(id)} className="text-button" download="Kestrel-Strait.json"><Icon name="save" size={18}/>Save replay</a>;
}

export function Outcome({ view, advance }: { view: KestrelSessionView; advance: () => void }) {
  const { outcome, recap, position, response } = view.play.debrief!;
  return <>
    <Banner label="Campaign outcome" mood={outcome.beaconHeld && outcome.partnerAccess ? "final" : "warning"}
      title={kestrelLabel(outcome.classification)}>Your final response was {kestrelLabel(response).toLowerCase()}.</Banner>
    <div className="wrap spread">
      <section className="account">
        <div className="objectives">
          <div><span className="eyebrow">Beacon</span><strong>{outcome.beaconHeld ? "Held" : "Lost"}</strong></div>
          <div><span className="eyebrow">Partner access</span><strong>{outcome.partnerAccess ? "Retained" : "Lost"}</strong></div>
        </div>
        <h2>What decided it</h2>
        <div className="changes">{recap.map(line => <p key={line}>{line}</p>)}</div>
      </section>
      <aside>
        <section className="costs">
          <span className="eyebrow"><Icon name={outcome.severeCosts.length ? "alert" : "check"} size={17}/>Severe costs</span>
          {outcome.severeCosts.length ? <ul>{outcome.severeCosts.map(cost => <li key={cost}>{kestrelLabel(cost)}</li>)}</ul>
            : <p>No severe costs remain.</p>}
        </section>
        <Position position={position} full/>
      </aside>
    </div>
    <footer className="action-bar">
      <div className="wrap">
        <Download id={view.id}/>
        <button type="button" className="primary" onClick={advance}>Read debrief <Icon name="next"/></button>
      </div>
    </footer>
  </>;
}

export function Debrief({ view, back, restart }: { view: KestrelSessionView; back: () => void; restart: () => void }) {
  const { play } = view;
  const debrief = play.debrief!;
  return <>
    <Banner label={kestrelLabel(debrief.outcome.classification)} title="What Ravellan intended" mood="quiet">
      Compare the brief you had each turn with the record that became available after the crisis.
    </Banner>
    <div className="wrap timeline">
      {play.windows.map((window, index) => <section key={window.cycle}>
        <h2><span>0{window.cycle}</span>{window.title}</h2>
        <div className="compare">
          <div><span className="eyebrow">Our assessment</span>
            <p>{debrief.whatHqBelieved[index].judgement}</p>
            <p className="source">{debrief.whatHqBelieved[index].warning.text}</p>
          </div>
          <div><span className="eyebrow">Ravellan’s actions</span><p>{debrief.whatActuallyHappened[index]}</p></div>
        </div>
        <details className="more">
          <summary>Turn {window.cycle} record <Icon name="down" size={16}/></summary>
          <RecordEntry play={play} index={index}/>
        </details>
      </section>)}
    </div>
    <footer className="action-bar">
      <div className="wrap">
        <button type="button" className="text-button" onClick={back}><Icon name="back"/>Outcome</button>
        <div className="actions">
          <Download id={view.id}/>
          <button type="button" className="primary" onClick={restart}>Play again <Icon name="next"/></button>
        </div>
      </div>
    </footer>
  </>;
}
