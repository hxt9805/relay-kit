#!/usr/bin/env node
import { runSessionStart } from "./mb.mjs";

function readFlag(argv, name) {
  const flag = `--${name}`;
  const prefix = `${flag}=`;
  let value;
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === flag) {
      const next = argv[i + 1];
      if (next && next.trim() && !next.startsWith("--")) {
        value = next;
        i++;
      }
    } else if (token.startsWith(prefix)) {
      const val = token.slice(prefix.length);
      if (val.trim()) value = val;
    }
  }
  return value;
}

const argv = process.argv.slice(1);
const format = (readFlag(argv, "format") || "agy").trim();
const cwd = readFlag(argv, "cwd");

const out = await runSessionStart({ format, cwd });
process.stdout.write(out);
