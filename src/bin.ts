#!/usr/bin/env node
import { runCli } from "./cli.js";

const { code, output } = runCli(process.argv.slice(2));
(code === 0 ? console.log : console.error)(output);
process.exitCode = code;
