import type { V2CampaignWindow, V2LatticeInvestment } from "./v2.js";

const labels: Record<string, string> = {
  "quiet-denial": "Quiet denial", "joint-visible-denial": "Joint visible denial",
  "hold-and-expose": "Hold and expose", "emergency-mobilisation": "Emergency mobilisation",
  "reserve-brittle": "Brittle reserve", "promise-breached": "Broken consultation promise",
  "concession-active": "Political concession", "liaison-breached": "Broken liaison obligation",
  "attribution-source-exposed": "Protected source exposed", "late-reaction": "Late reaction",
  "emergency-surge": "Emergency surge", overreaction: "Overreaction",
  "strategic-success": "Strategic success", "costly-success": "Costly success",
  "operational-defeat": "Operational defeat", "political-defeat": "Political defeat",
  "landing-force-staging": "Landing forces", "operational-sequence": "Recent operations",
  "auxiliary-tasking": "Pressure vessels",
};

export function kestrelLabel(value: string): string {
  const words = value.replace(/-c[1-3]$/, "").replace(/-/g, " ");
  return labels[value] ?? words.charAt(0).toUpperCase() + words.slice(1);
}

export function kestrelLatticeLabel(value: V2LatticeInvestment): string {
  switch (value.state) {
    case "operational": return "Operational";
    case "unreachable": return `Closed on turn ${value.missedAtCycle}`;
    case "on-track": return `${value.protectedThroughCycle} of 3 turns protected`;
  }
}

// A report can arrive, support a judgement and explain a warning at the same time.
// Keep the original brief intact for replay, printing each item once with all its roles.
export function kestrelReports(brief: V2CampaignWindow["brief"]) {
  type Report = V2CampaignWindow["brief"]["basis"][number];
  const seen = new Map<string, { report: Report; roles: string[] }>();
  const add = (item: Report | null, role: string) => {
    if (!item) return;
    const key = JSON.stringify([item.report, item.source, item.limitations]);
    const row = seen.get(key) ?? { report: item, roles: [] };
    row.roles.push(role);
    seen.set(key, row);
  };
  add(brief.newCollectionReport, "New report");
  for (const item of brief.basis) add(item, "Assessment");
  for (const item of brief.contrary) add(item, "Contrary report");
  add(brief.warning.report, "Direct warning");
  return [...seen.values()];
}
