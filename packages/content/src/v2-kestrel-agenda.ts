import type { V2KestrelAgendaContent, V2Officer, V2StaffCourse, V2StaffIssue } from "@brass-ledger/shared";

const beacon = ["beacon-security"] as const;
const partner = ["partner-cooperation"] as const;
const understanding = ["ravellan-understanding"] as const;
const reserve = ["reserve-readiness"] as const;
const shipping = ["civilian-shipping"] as const;
const consultation = ["partner-consultation"] as const;
const quiet = "quiet-preparation" as const;
const visible = "visible-deterrence" as const;
const joint = "partner-consultation" as const;
const weaker = ["weaker-deterrence"] as const;
const friction = ["political-friction"] as const;
const strain = ["reserve-strain"] as const;

function issue(id: string, officer: V2Officer, courses: readonly V2StaffCourse[], professionalOrder: readonly string[]): V2StaffIssue {
  return { id, officer, courses, professionalOrder };
}

function investment(cycle: 1 | 2 | 3): V2StaffIssue {
  const protect = `protect-lattice-c${cycle}`;
  const leave = `leave-lattice-unprotected-c${cycle}`;
  return issue(`c${cycle}-lattice-investment`, "intelligence", [
    { id: leave }, { id: protect, supports: understanding },
  ], [leave, protect]);
}

/** Authored course vocabulary and tie orders from contract 36. Dynamic gates are resolved in sim. */
export const kestrelAgendaContent = {
  1: [
    issue("c1-beacon-watch", "operations", [
      { id: "ordinary-watch", style: quiet, costs: weaker },
      { id: "reinforce-watch", supports: beacon, crossesBoundary: reserve, style: quiet, costs: strain },
    ], ["ordinary-watch", "reinforce-watch"]),
    issue("c1-partner-consultation", "political", [
      { id: "informal-liaison" },
      { id: "formal-consultation-agreement", supports: partner, style: joint },
    ], ["informal-liaison", "formal-consultation-agreement"]),
    investment(1),
  ],
  2: [
    issue("c2-shipping-response", "operations", [
      { id: "quiet-escort", crossesBoundary: shipping, style: quiet, costs: weaker },
      { id: "visible-patrol-surge", supports: beacon, crossesBoundary: reserve, style: visible, costs: strain },
      { id: "reroute-and-monitor", supports: understanding, crossesBoundary: shipping, style: quiet, costs: [...friction, ...weaker] },
    ], ["quiet-escort", "visible-patrol-surge", "reroute-and-monitor"]),
    issue("c2-public-posture", "political", [
      { id: "remain-silent", style: quiet, costs: weaker },
      { id: "joint-non-attributive-warning", supports: partner, style: joint },
      { id: "public-accusation", requiresIntervention: true, crossesBoundary: consultation, style: visible, costs: friction },
    ], ["remain-silent", "joint-non-attributive-warning"]),
    investment(2),
  ],
  3: [
    issue("c3-reserve-posture", "operations", [
      { id: "forward-reserve-preparation", supports: beacon, crossesBoundary: reserve, style: quiet, costs: strain },
      { id: "hold-reserve", style: quiet, costs: weaker },
    ], ["forward-reserve-preparation", "hold-reserve"]),
    issue("c3-focused-collection", "intelligence", [
      { id: "maintain-current-coverage", supports: beacon, style: quiet },
      { id: "focus-staging-collection", supports: understanding, style: quiet, costs: weaker },
    ], ["focus-staging-collection", "maintain-current-coverage"]),
    issue("c3-partner-reassurance", "political", [
      { id: "routine-contact" },
      { id: "reassure-partner", supports: partner, style: joint },
    ], ["routine-contact", "reassure-partner"]),
    investment(3),
  ],
  4: [
    issue("c4-exploit-lull", "operations", [
      { id: "recover-reserve", style: quiet, costs: weaker },
      { id: "prepare-beacon-quietly", supports: beacon, crossesBoundary: reserve, style: quiet, costs: strain },
      { id: "press-visible-advantage", supports: beacon, crossesBoundary: [...reserve, ...consultation], style: visible, costs: [...strain, ...friction] },
    ], ["prepare-beacon-quietly", "recover-reserve", "press-visible-advantage"]),
    issue("c4-partner-liaison", "intelligence", [
      { id: "do-not-request-liaison" },
      { id: "request-partner-liaison", requiresIntervention: true, supports: understanding, style: joint },
    ], ["do-not-request-liaison"]),
  ],
  5: [
    issue("c5-beacon-posture", "operations", [
      { id: "quiet-reinforce-beacon", supports: beacon, style: quiet },
      { id: "visible-reinforce-beacon", supports: beacon, crossesBoundary: reserve, style: visible, costs: strain },
      { id: "hold-beacon-posture", style: quiet, costs: weaker },
    ], ["hold-beacon-posture", "quiet-reinforce-beacon", "visible-reinforce-beacon"]),
    issue("c5-reserve-decision", "operations", [
      { id: "keep-reserve-forward", supports: beacon, crossesBoundary: reserve, style: quiet, costs: strain },
      { id: "emergency-consolidation", style: quiet, costs: weaker },
    ], ["keep-reserve-forward", "emergency-consolidation"]),
    issue("c5-partner-authority", "political", [
      { id: "honour-consultation", supports: partner, style: joint },
      { id: "act-then-inform", supports: beacon, crossesBoundary: consultation, style: visible, costs: friction },
      { id: "political-concession", supports: partner, style: joint, costs: friction },
    ], ["honour-consultation", "political-concession", "act-then-inform"]),
    issue("c5-attribution", "political", [
      { id: "hold-attribution", style: quiet },
      { id: "use-attribution", requiresIntervention: true },
    ], ["hold-attribution"]),
  ],
} satisfies V2KestrelAgendaContent;
