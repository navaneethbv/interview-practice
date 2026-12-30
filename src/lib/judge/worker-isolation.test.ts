import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { it } from "node:test";
import ts from "typescript";
import { buildJsProgram, splitCompileError } from "./javascript";
import { grade } from "./grade";
import type { FunctionSpec } from "./types";

type Message = { type: string; line?: string; error?: string; js?: string };
async function request(data: object) {
  const messages: Message[] = [];
  let done!: () => void;
  const finished = new Promise<void>((resolve) => { done = resolve; });
  const self = { ts, postMessage: (message: Message) => {
    messages.push(message);
    if (message.type === "done" || message.type === "transpiled") done();
  }, onmessage: (event: unknown) => { void event; } };
  const context = vm.createContext({ self, fetch: () => {}, importScripts: () => {}, WebAssembly, TextDecoder, TextEncoder, atob, performance, console, setTimeout, clearTimeout });
  vm.runInContext(fs.readFileSync("public/js-worker.js", "utf8"), context);
  self.onmessage({ data: { id: 1, ...data } });
  await finished;
  return { messages, result: messages.at(-1)!, stdout: messages.filter((m) => m.type === "line").map((m) => m.line).join("\n") };
}

const spec: FunctionSpec = { id: "add", style: "leetcode", function: { python: "add", java: "add" }, params: [{ name: "a", type: "int" }, { name: "b", type: "int" }], returns: "int", tests: [{ input: [2, 3], expected: 5 }] };

it("runs JavaScript without exposing worker networking or message capabilities", async () => {
  const r = await request({ type: "run", program: '__emit(JSON.stringify([typeof fetch, typeof self, typeof importScripts, typeof WebSocket]));' });
  assert.equal(r.result.error, undefined);
  assert.equal(r.stdout, '["undefined","undefined","undefined","undefined"]');
});

it("runs the generated harness in the isolated interpreter", async () => {
  const r = await request({ type: "run", program: buildJsProgram(spec, "function add(a,b) { console.log('sum'); return a+b; }", spec.tests) });
  const outcome = grade({ spec, tests: spec.tests, stdout: r.stdout, fatal: r.result.error });
  assert.equal(outcome.verdict, "Accepted", JSON.stringify(outcome));
});

it("preserves syntax and runtime error verdicts in the isolated interpreter", async () => {
  const syntax = await request({ type: "run", program: buildJsProgram(spec, "function add( {", spec.tests) });
  assert.ok(splitCompileError(syntax.stdout).compileError);
  const crash = await request({ type: "run", program: buildJsProgram(spec, "function add(a,b) {\n throw new Error('broken');\n}", spec.tests) });
  const outcome = grade({ spec, tests: spec.tests, stdout: crash.stdout, fatal: crash.result.error });
  assert.equal(outcome.verdict, "Runtime Error", JSON.stringify(outcome));
  assert.ok(outcome.cases[0].error?.includes("line 2"), JSON.stringify(outcome));
});

it("transpiles TypeScript and executes it with the same isolation", async () => {
  const transpiled = await request({ type: "transpile", code: "function add(a: number, b: number): number { return a+b; }" });
  assert.equal(transpiled.result.error, undefined);
  const r = await request({ type: "run", program: buildJsProgram(spec, transpiled.result.js!, spec.tests) });
  assert.equal(grade({ spec, tests: spec.tests, stdout: r.stdout, fatal: r.result.error }).verdict, "Accepted");
});

it("reports a thrown null instead of failing to describe it", async () => {
  const r = await request({ type: "run", program: "throw null;" });
  assert.equal(r.result.type, "done");
  assert.doesNotMatch(r.result.error ?? "", /Cannot read|TypeError/);
  assert.match(r.result.error ?? "", /null/);
});

it("retries the TypeScript compiler download after a failure", async () => {
  const messages: Message[] = [];
  let online = false;
  const self: Record<string, unknown> & { onmessage?: (event: unknown) => void } = { postMessage: (message: Message) => messages.push(message) };
  const importScripts = () => {
    if (!online) throw new Error("offline");
    self.ts = ts;
  };
  const context = vm.createContext({ self, importScripts, WebAssembly, TextDecoder, TextEncoder, atob, performance, console, setTimeout, clearTimeout });
  vm.runInContext(fs.readFileSync("public/js-worker.js", "utf8"), context);
  self.onmessage!({ data: { id: 1, type: "transpile", code: "let a: number;" } });
  assert.match(messages[0].error ?? "", /offline/);
  online = true;
  self.onmessage!({ data: { id: 2, type: "transpile", code: "let a: number;" } });
  assert.equal(messages[1].error, undefined);
  assert.match(messages[1].js ?? "", /let a/);
});

it("retries the Python runtime download and decodes characters split between writes", async () => {
  type Stream = { write: (buffer: Uint8Array) => number };
  const messages: Message[] = [];
  let online = false;
  let stdout!: Stream;
  const python = {
    setStdout: (stream: Stream) => { stdout = stream; },
    setStderr: () => {},
    globals: { get: () => () => ({ set() {}, get: () => null, destroy() {} }) },
    runPython: (code: string) => {
      if (code !== "runner") return;
      const bytes = new TextEncoder().encode("né\n");
      stdout.write(bytes.subarray(0, 2));
      stdout.write(bytes.subarray(2));
    },
  };
  const loadPyodide = async () => python;
  const self: Record<string, unknown> & { onmessage?: (event: unknown) => Promise<void> } = { postMessage: (message: Message) => messages.push(message) };
  const importScripts = () => {
    if (!online) throw new Error("offline");
    self.loadPyodide = loadPyodide;
  };
  vm.runInContext(fs.readFileSync("public/pyodide-worker.js", "utf8"), vm.createContext({ self, importScripts, loadPyodide, TextDecoder }));
  const data = { id: 1, prelude: "", user: "", runner: "runner" };
  await self.onmessage!({ data });
  assert.match(messages.at(-1)?.error ?? "", /offline/);
  online = true;
  await self.onmessage!({ data });
  assert.equal(messages.at(-1)?.error, undefined);
  assert.deepEqual(messages.filter((m) => m.type === "line").map((m) => m.line), ["né"]);
});
