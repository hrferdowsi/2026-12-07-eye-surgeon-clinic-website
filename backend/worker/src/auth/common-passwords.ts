// The common passwords `checkPassword` refuses (openapi.yaml Q7, BA-103, R53). Written by
// backend/worker/scripts/common-passwords.mjs from a public list; do not edit by hand.
//
// Source: none yet. Licence: none yet.
// NO LIST HAS BEEN ADDED: making one needs a public list file whose licence allows it. Until the
// script has been run, only the other five refusals apply (cr-11 cycle 3 report).

const ENTRIES = ``

/** Lower case, one entry a line in ENTRIES, commonest first. */
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set(ENTRIES.split('\n').filter(Boolean))
