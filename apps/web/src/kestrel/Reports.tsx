import {
  kestrelLabel, kestrelLatticeLabel, kestrelReports, type V2CampaignWindow, type KestrelPlay,
} from "@brass-ledger/shared";
import { Icon } from "./Primitives";

type Brief = V2CampaignWindow["brief"];
type PublicPosition = V2CampaignWindow["position"];

function Report({ item, roles }: { item: Brief["basis"][number]; roles: string[] }) {
  return <div className="receipt">
    <span className="eyebrow">{roles.join(" · ")}</span>
    <p>{item.report}</p>
    <p className="source">{item.source}. {item.limitations.join(" ")}</p>
  </div>;
}

export function Briefing({ brief }: { brief: Brief }) {
  const reports = kestrelReports(brief);
  const arriving = reports.filter(({ roles }) => roles.includes("New report"));
  const evidence = reports.filter(({ roles }) => !roles.includes("New report"));
  const warning = brief.warning.state === "usable";
  return <section className="briefing">
    <div className="eyebrow"><Icon name="intelligence" size={18}/>{brief.heading}</div>
    <p className="judgement">{brief.judgement}</p>
    {brief.update && <p>{brief.update}</p>}
    <p className={warning ? "warning active" : "warning"}>
      <Icon name={warning ? "alert" : "signal"}/>{brief.warning.text}
    </p>
    {brief.collectionNote && <div className="arrival">
      <p>{brief.collectionNote}</p>
      {arriving.map(({ report, roles }) => <Report key={report.report} item={report} roles={roles}/>)}
    </div>}
    {brief.caseUpdate && <p className="flag">{brief.caseUpdate}</p>}
    <p className="gap">{brief.gap}</p>
    <p className="watch">{brief.watch}</p>
    {evidence.length > 0 && <details className="more">
      <summary>Evidence behind the brief <span>({evidence.length})</span><Icon name="down" size={16}/></summary>
      {evidence.map(({ report, roles }, i) => <Report key={i} item={report} roles={roles}/>)}
    </details>}
  </section>;
}

export function Claim({ current }: { current: V2CampaignWindow }) {
  if (!current.claim || !current.claimSupport) return null;
  return <section className="claim">
    <div className="eyebrow"><Icon name="signal" size={17}/>Protected source</div>
    <p>{current.claim}</p>
    <p className="flag">{current.claimCost}</p>
    <details className="more">
      <summary>Reports supporting this claim<Icon name="down" size={16}/></summary>
      {current.claimSupport.map((report, i) => <Report key={i} item={report} roles={[i === 0 ? "Evidence" : "Corroboration"]}/>)}
    </details>
  </section>;
}

export function KeyValues({ items }: { items: [string, string][] }) {
  return <dl className="readings">{items.map(([key, value]) =>
    <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>;
}

export function Position({ position, full = false }: { position: PublicPosition; full?: boolean }) {
  const basics: [string, string][] = [
    ["Beacon exposure", kestrelLabel(position.beaconExposure)],
    ["Defence plan", kestrelLabel(position.beaconPreparation)],
    ["Reserve", kestrelLabel(position.reserveCondition)],
    ["Partner consent", kestrelLabel(position.partnerConsent)],
  ];
  const promises: [string, string][] = [
    ["Consultation promise", kestrelLabel(position.consultationPromise)],
    ["Partner authority", kestrelLabel(position.partnerAuthority)],
    ["Political concession", kestrelLabel(position.politicalConcession)],
    ["Liaison obligation", kestrelLabel(position.liaisonObligation)],
    ["Lattice", kestrelLatticeLabel(position.latticeInvestment)],
    ["Protected source", position.usedClaim ? "Exposed on turn " + position.usedClaim.turn : "Secure"],
  ];
  return <section className="position">
    <div className="eyebrow"><Icon name="compass" size={17}/>Coalition position</div>
    <KeyValues items={full ? [...basics, ...promises] :
      [...basics, ...promises.filter(([,v]) => !["None", "Pending", "Secure"].includes(v))]}/>
    {position.usedClaim && <p className="source">{position.usedClaim.claim}</p>}
  </section>;
}

export function RecordEntry({ play, index }: { play: KestrelPlay; index: number }) {
  const beat = play.consequences[index];
  const window = play.windows[index];
  return <div className="record-entry">
    {beat ? <>
      <ul className="order-list">{beat.orders.map(order => <li key={order}>{order}</li>)}</ul>
      <p>{beat.headline}</p>
      {beat.changes.map(change => <p key={change}>{change}</p>)}
    </> : play.debrief && <p>You chose {kestrelLabel(play.debrief.response)}.</p>}
    <details className="more">
      <summary>Briefing before orders <Icon name="down" size={16}/></summary>
      <Briefing brief={window.brief}/>
      <Claim current={window}/>
      <Position position={window.position} full/>
    </details>
  </div>;
}

export function StandingOrders({ intent }: { intent: V2CampaignWindow["standingIntent"] }) {
  return <KeyValues items={[
      ["Priority", kestrelLabel(intent.mainPriority)],
      ["Protect", kestrelLabel(intent.redLine)],
      ["Accept", kestrelLabel(intent.toleratedCost)],
      ["Staff approach", kestrelLabel(intent.defaultStyle)],
  ]}/>;
}

export function Log({ play }: { play: KestrelPlay }) {
  const current = play.windows.at(-1)!;
  return <div className="log">
    <h3>Standing direction</h3>
    <StandingOrders intent={current.standingIntent}/>
    <Position position={play.debrief?.position ?? current.position} full/>
    <h3>Issued orders</h3>
    {!play.consequences.length && <p>After each turn, your orders and the reports available at the time will appear here.</p>}
    {play.windows.map((window, i) => (play.consequences[i] || play.debrief) && <details className="more" key={window.cycle}>
      <summary>Turn {window.cycle} · {window.title}<Icon name="down" size={16}/></summary>
      <RecordEntry play={play} index={i}/>
    </details>)}
  </div>;
}
