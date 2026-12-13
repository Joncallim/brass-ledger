# Command Room

[Contract 28](../../Brass%20Ledge%20Documentation/GROCER/POTATO/V2/28-COMMAND-ROOM-INTERACTION-CONTRACT.md) defines the interaction. [Contract 38](../../Brass%20Ledge%20Documentation/GROCER/POTATO/V2/38-PLAYER-SAFE-PROJECTION-CONTRACT.md) defines what the player may see. These contracts govern the private browser study.

The player should be able to say what staff will do if left alone, which orders they changed and what they still need to decide. [Orders](../../apps/web/src/kestrel/Orders.tsx) presents the server’s current agenda, its reasons, alternate courses, disagreement and cost. [Reports](../../apps/web/src/kestrel/Reports.tsx) keeps the assessment, direct warning and public claim separate. The same record is available from the campaign log.

Review turns four through six with the [browser tests](../../apps/web/e2e/kestrel.spec.ts) and [screen evidence](../../production/qa/evidence/kestrel/README.md). Watch whether a player can redirect a Lattice question, explain a conflict on turn five, change an order without losing other choices and distinguish a final response from a forecast. The server decides whether the draft can be issued.

[Stories 005 and 007](../../production/epics/brass-ledger-v2-kestrel-strait-slice/EPIC.md#stories) remain open pending human review.
