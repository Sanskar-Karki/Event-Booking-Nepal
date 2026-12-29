import { createInterface } from "node:readline/promises";

/** Asks in the terminal for what was not given as an option, until the answer is one that can be used */
export function asker() {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return {
    async ask(value: string | undefined, question: string, ok: (s: string) => boolean, or = "") {
      if (value !== undefined) {
        if (!ok(value)) throw new Error(`Not valid: ${question} "${value}"`);
        return value;
      }
      for (;;) {
        const a = (await rl.question(`${question}${or ? ` [${or}]` : ""}: `)).trim() || or;
        if (ok(a)) return a;
      }
    },
    close: () => rl.close(),
  };
}

export const isPhone = (s: string) => /^\+?\d{7,15}$/.test(s.replace(/[\s().-]/g, ""));
