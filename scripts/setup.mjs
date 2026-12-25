#!/usr/bin/env node
// Fetches the organizers' kit at the version this project was built and tested with.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const KIT = join(ROOT, "vendor/agentic-web");
const VERSION = "2775370b561495317472a1edaf879d1dbf28f353";
const git = (...args) => { const { status } = spawnSync("git", args, { stdio: "inherit" }); if (status) process.exit(status); };
if (existsSync(KIT)) { console.log("The kit is already in vendor/agentic-web."); process.exit(0); }
mkdirSync(KIT, { recursive: true });
git("-C", KIT, "init", "-q");
git("-C", KIT, "fetch", "-q", "--depth", "1", "https://github.com/cognizant-ai-labs/agentic-web.git", VERSION);
git("-C", KIT, "checkout", "-q", "FETCH_HEAD");
console.log("The kit is ready.");
