#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { runCli } from "./cli.ts";
import { playInteractive } from "./interactive.ts";

const args = process.argv.slice(2);

if (args[0] === "game") {
  const { values } = parseArgs({
    args: args.slice(1),
    options: { seed: { type: "string" }, tonpuu: { type: "boolean" } },
  });
  const rl = createInterface({ input: process.stdin, terminal: false });
  const lines = rl[Symbol.asyncIterator]();
  await playInteractive(
    {
      write: (text) => process.stdout.write(text),
      read: async (prompt) => {
        process.stdout.write(prompt);
        const next = await lines.next();
        if (next.done) {
          process.stdout.write("\n");
          return null;
        }
        // パイプで渡した入力でも見やすいよう、端末でなければ入力を表示する
        if (!process.stdin.isTTY) process.stdout.write(`${next.value}\n`);
        return next.value;
      },
    },
    {
      ...(values.seed !== undefined ? { seed: Number(values.seed) } : {}),
      length: values.tonpuu ? "tonpuu" : "hanchan",
    },
  );
  rl.close();
} else {
  const { code, output } = runCli(args);
  (code === 0 ? console.log : console.error)(output);
  process.exitCode = code;
}
