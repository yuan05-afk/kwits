// Makes the made-up street's keys and tallies. Everything here is for the sample street
// only, and is public on purpose, so a judge can play all five owners. A real street's
// keys never go into a repository.
import { writeFileSync } from "node:fs";
import { newStallKeys, newStreetKey } from "../../core/slips.js";

const stalls = ["nenas_panaderya", "tonio_print", "reys_talyer", "luz_tailoring", "koryente"];
const keys = {};
for (const id of stalls) keys[id] = await newStallKeys();
writeFileSync(new URL("sample-keys.json", import.meta.url), JSON.stringify({
  note: "SAMPLE ONLY. These keys belong to a made-up street and protect nothing.", streetKey: newStreetKey(), stalls: keys }, null, 2) + "\n");
