# Consequence Reveal

[Contract 29](../../Brass%20Ledge%20Documentation/GROCER/POTATO/V2/29-CONSEQUENCE-REVEAL-CONTRACT.md) defines the reveal and debrief. [Contract 38](../../Brass%20Ledge%20Documentation/GROCER/POTATO/V2/38-PLAYER-SAFE-PROJECTION-CONTRACT.md) governs the historical information boundary.

The player should be able to identify a consequence, name the decision or prior condition behind it and form a plan for the next turn. [Campaign](../../apps/web/src/kestrel/Campaign.tsx) shows a headline and up to four other changes. Longer records expand in place. The campaign log keeps the orders, who issued them and the brief the player had at the time.

[The shared campaign readout](../../packages/headless/src/kestrel-reveal.ts) uses verified orders and the combined result. Review a kept promise, a breach followed by reassurance, a warning that expires and a warning that is refreshed. The outcome must use the position after the response. Only the debrief compares the original reports against Ravellan’s actions.

[Stories 006 and 008](../../production/epics/brass-ledger-v2-kestrel-strait-slice/EPIC.md#stories) remain open pending human review. Compare the [screen evidence](../../production/qa/evidence/kestrel/README.md) with an unprompted retelling after play.
