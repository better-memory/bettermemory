#!/usr/bin/env node
import { runCli } from "./run-cli.ts";

const outcome = await runCli(process.argv.slice(2), process.cwd());
if (outcome.ok) process.stdout.write(`${outcome.value}\n`);
else {
  process.stderr.write(`bettermemory: ${outcome.error.message}\n`);
  process.exitCode = 1;
}
process.exit();
