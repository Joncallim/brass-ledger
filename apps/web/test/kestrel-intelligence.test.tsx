import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { kestrelBriefCopy, resolveKestrelContent } from "@brass-ledger/content";
import { kestrelReports, v2CampaignBriefTextSchema, v2IntelligenceBriefSchema } from "@brass-ledger/shared";
import { projectBriefText } from "../../../packages/headless/src/kestrel-window";
import { report } from "../../../packages/headless/src/lab/algebra";
import { vectors } from "../../../packages/headless/src/lab/envelope";
import { buildBrief, reduceAssessment, reduceWarning } from "../../../packages/sim/src/v2-hq-belief-core";
import { Briefing } from "../src/kestrel/Reports";

// The synthetic reports cover four combinations that real producers cannot emit.
// Run the real reducers, player projection, schema and component without a debug API.
test("all 15 presentation states keep the judgement, gap, warning, contrary evidence and limitations separate", () => {
  const content = resolveKestrelContent();
  const patterns = new Set<string>();
  const escaped = (s: string) => s.replaceAll("&", "&amp;").replaceAll("'", "&#x27;");
  for (const row of vectors.assessmentTruthTable) {
    for (const warned of row.Pdiag || row.Pind ? [true, false] : [false]) {
      const evidence = [
        report(warned ? "lattice-landing-concentration" : "lattice-sync-preparation-sequence"),
        report("lattice-auxiliary-coercive"),
        report(warned ? "focused-staging-buildup" : "staging-logistics-anomaly"),
        report("combat-elements-dispersed"),
      ].filter((_, i) => [row.Pdiag, row.Cdiag, row.Pind, row.Cind][i]);
      const { assessment } = reduceAssessment(evidence, content.recommendation.definitions);
      const current = evidence.filter(report => report.warningRole === "usable");
      const warning = reduceWarning(current);
      const { warningStatementRef, warningBasisEvidence, ...products } = buildBrief(assessment, warning, evidence, current);
      patterns.add(assessment.basisPattern + "/" + warning.state);
      const source = v2IntelligenceBriefSchema.parse({
        ...products, warning: { state: warning.state, statementRef: warningStatementRef, basisEvidence: warningBasisEvidence },
      });
      const brief = v2CampaignBriefTextSchema.parse({
        ...projectBriefText(source, 5, content), update: null, newCollectionReport: null, collectionNote: null, caseUpdate: null,
      });
      const html = renderToStaticMarkup(<Briefing brief={brief}/>);
      assert.equal(html.includes('class="warning active"'), warned);
      assert.ok(html.includes(escaped(kestrelBriefCopy[warned ? "intel.warning.usable" : "intel.warning.none-late"]!)));
      for (const ref of [source.judgementRef, source.keyGapRef, source.watchForRef]) {
        assert.equal(html.split(escaped(kestrelBriefCopy[ref]!)).length, 2);
      }
      for (const { report: item, roles } of kestrelReports(brief)) {
        assert.equal(html.split(escaped(item.report)).length, 2);
        for (const text of [item.source, ...item.limitations, ...roles]) assert.ok(html.includes(escaped(text)), text);
      }
      assert.doesNotMatch(html, /instanceId|basisPattern|intel\.|diagnostic|confidence|genuine_preparation/);
      assert.equal(v2CampaignBriefTextSchema.safeParse({ ...brief, warning: { ...brief.warning, state: warned ? "none" : "usable" } }).success, false);
    }
  }
  assert.equal(patterns.size, 15);
});
