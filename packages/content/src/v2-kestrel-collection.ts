import { createHash } from "node:crypto";
import {
  canonicalV2Json,
  v2LatticeTargetSchema,
  v2RavellanNormalActionSchema,
  v2RavellanPreparationSchema,
  type V2CollectionModel,
} from "@brass-ledger/shared";

/** Contract 26 owns applicability and timing. 23C owns evidence semantics. */
export const kestrelCollectionModel: V2CollectionModel = {
  id: "kestrel-collection-v1",
  targets: v2LatticeTargetSchema.options,
  defaultOrder: {
    "beacon-security": ["landing-force-staging", "operational-sequence", "auxiliary-tasking"],
    "partner-cooperation": ["operational-sequence", "auxiliary-tasking", "landing-force-staging"],
    "ravellan-understanding": ["auxiliary-tasking", "operational-sequence", "landing-force-staging"],
  },
  resultWindows: { 4: { arrival: 5, normalCut: 5 }, 5: { arrival: 6, normalCut: 5 } },
  taskPolicy: { maturity: "operational", selectionsPerWindow: 1, oneShot: true, interventionCost: 0 },
  liaisonPolicy: { maturity: "unreachable", cycle: 4, order: "request-partner-liaison", arrival: 5, interventionCost: 1 },
  rawDomains: { preparation: v2RavellanPreparationSchema.options, normalAction: v2RavellanNormalActionSchema.options },
  landingFacts: { none: "no-concentration-observed", developing: "concentration-observed", ready: "concentration-observed" },
  auxiliaryRule: { coerciveWhenPreparation: "none", coerciveActions: ["probe_shipping", "seed_deception"] },
  sequenceRule: {
    normalCuts: [4, 5],
    preparationAction: "prepare_beacon_seizure",
    preparationCounts: { 2: "two-prepare", 1: "one-prepare" },
    fallback: { withCoerciveAction: "coercive", otherwise: "partial" },
  },
  definitions: {
    landing: {
      "no-concentration-observed": "lattice-landing-dispersed",
      "concentration-observed": "lattice-landing-concentration",
    },
    auxiliary: { "coercive-tasking": "lattice-auxiliary-coercive", mixed: "lattice-auxiliary-mixed" },
    sequence: {
      "two-prepare": "lattice-sync-preparation-sequence",
      "one-prepare": "lattice-sync-preparation-signal",
      coercive: "lattice-sync-coercive-sequence",
      partial: "lattice-sync-partial",
    },
    liaison: { "coercive-tasking": "liaison-auxiliary-coercive-links", mixed: "liaison-auxiliary-unclear" },
  },
};

export const kestrelCollectionModelDigest = createHash("sha256")
  .update(canonicalV2Json(kestrelCollectionModel)).digest("hex");
