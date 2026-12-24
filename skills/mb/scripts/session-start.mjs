#!/usr/bin/env node
import { runSessionStart } from "./mb.mjs";

const idx = process.argv.indexOf("--format");
const format = idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : "agy";
const cwdIdx = process.argv.indexOf("--cwd");
const cwd = cwdIdx !== -1 && process.argv[cwdIdx + 1] ? process.argv[cwdIdx + 1] : undefined;

const out = await runSessionStart({ format, cwd });
process.stdout.write(out);
