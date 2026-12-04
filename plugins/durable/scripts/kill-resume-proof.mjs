// SC-001 of webboxesai spec 030, against a scripted model (no network): a process killed with SIGKILL in the middle of a
// tool call is reopened, resumes, and finishes the run without repeating a side effect that had finished.
//
//   node scripts/kill-resume-proof.mjs            both variants
//   node scripts/kill-resume-proof.mjs unsafe     a tool not declared replay-safe (the default)
//   node scripts/kill-resume-proof.mjs safe       a tool declared `replay: "safe"`
//
// One side-effect log is shared by the three processes. The run:
//   write_note (side effect, finishes)  ->  slow_step (starts, is killed)  ->  the resumed process  ->  FINISHED
// "unsafe": slow_step is not run again; the model is told it "was interrupted and may have partially run".
// "safe": slow_step is run again; write_note, which had finished, is not.
// Either way the retried submit (same requestId) is the same submission, and write_note ran exactly once.
//
// It imports the sources through Node's type stripping (Node >= 22.18), so it needs no build.

import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const self = fileURLToPath(import.meta.url);
// Children are started as: run|resume <db> <variant> <effects log>; anything else on the command line selects variants.
const [, , role = "all", dbPath = "", variant = "unsafe", effectsPath = ""] = process.argv;

async function load() {
	const durable = await import("../src/index.ts");
	const model = await import("../src/model/index.ts");
	const schema = await import("../src/schema/index.ts");
	const context = await import("../src/kernel/context/index.ts");
	const sqlite = await import("../src/storage/sqlite/node.ts");
	return { ...durable, ...model, ...schema, ...context, ...sqlite };
}

/** The agent process: a Harness on the SQLite file, a scripted model, two tools. */
async function agent(kind) {
	const d = await load();
	const effect = (text) => appendFileSync(effectsPath, `pid=${process.pid} ${text}\n`);

	const writeNote = d.defineTool({
		name: "write_note",
		description: "Writes a note (a side effect).",
		parameters: d.obj({ text: d.str() }),
		execute: async (args) => {
			effect(`EFFECT write_note ${args.text}`);
			return { output: [{ type: "text", text: "note written" }] };
		},
	});
	const slowStep = d.defineTool({
		name: "slow_step",
		description: "A slow step with an external side effect.",
		parameters: d.obj({ label: d.str() }),
		...(variant === "safe" ? { replay: "safe" } : {}),
		execute: async (args, exec) => {
			effect(`EFFECT slow_step START ${args.label}`);
			console.log("SLOW_START"); // the orchestrator kills this process here
			await new Promise((resolve, reject) => {
				const timer = setTimeout(resolve, 1500);
				exec.signal?.addEventListener("abort", () => (clearTimeout(timer), reject(exec.signal.reason)), { once: true });
			});
			effect(`EFFECT slow_step END ${args.label}`);
			return { output: [{ type: "text", text: "slow step done" }] };
		},
	});
	const registry = d.createRegistry();
	registry.install(d.defineExtension({ name: "proof", tools: [writeNote, slowStep] }));

	// The model is a script: the first process asks for the two tools; the resumed one only has to answer the run's
	// last request, and checks what the transcript tells it about the tool the kill interrupted.
	const faux = d.fauxProvider();
	const lastResult = (request) => request.messages.filter((m) => m.role === "toolResult").at(-1);
	faux.setResponses(
		kind === "run"
			? [
					d.fauxAssistantMessage([d.fauxToolCall("write_note", { text: "bill-import-start" }, { id: "n1" })], { stopReason: "toolUse" }),
					d.fauxAssistantMessage([d.fauxToolCall("slow_step", { label: "categorise" }, { id: "s1" })], { stopReason: "toolUse" }),
					d.fauxAssistantMessage([d.fauxText("FINISHED")]),
				]
			: variant === "safe"
				? [d.fauxAssistantMessage([d.fauxText("FINISHED")])]
				: [
						(request) => {
							const result = lastResult(request);
							const text = result?.content?.map((c) => c.text).join("") ?? "";
							effect(`MODEL saw: ${JSON.stringify(text)}`);
							return d.fauxAssistantMessage([d.fauxText("FINISHED")]);
						},
					],
	);
	const models = d.createModels();
	models.setProvider(faux.provider);

	const harness = await d.Harness.open(
		await d.openNodeSqliteStorage(dbPath),
		{ models, registry, settings: { toolExecution: "sequential" } },
		d.BACKGROUND_CONTEXT,
	);
	const root = await harness.root(d.BACKGROUND_CONTEXT, { agent: { model: { provider: "faux", modelId: "faux-1" } } });
	if (kind === "resume") harness.resume();
	// The same requestId in both processes: the second submit must give the first's submission back.
	const submission = await root.submit(
		{ type: "input", requestId: "job-1", content: "Write the note, then run the slow step, then say FINISHED." },
		d.BACKGROUND_CONTEXT,
	);
	console.log(`SUBMISSION ${submission.id}`);
	const settled = await submission.wait(d.BACKGROUND_CONTEXT);
	console.log(`SETTLED ${settled.status}`);
	await harness.close(d.BACKGROUND_CONTEXT);
}

function child(kind, db, which, effects) {
	const proc = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", self, kind, db, which, effects], {
		stdio: ["ignore", "pipe", "inherit"],
	});
	const lines = [];
	let onLine = () => {};
	let buffer = "";
	proc.stdout.on("data", (data) => {
		buffer += data;
		for (let at = buffer.indexOf("\n"); at >= 0; at = buffer.indexOf("\n")) {
			const line = buffer.slice(0, at);
			buffer = buffer.slice(at + 1);
			lines.push(line);
			onLine(line);
		}
	});
	const exited = new Promise((resolve) => proc.on("exit", (code, signal) => resolve({ code, signal })));
	return { proc, lines, exited, waitFor: (text) => new Promise((resolve) => { if (lines.some((l) => l.includes(text))) resolve(); else onLine = (l) => l.includes(text) && resolve(); }) };
}

async function orchestrate(which) {
	const directory = mkdtempSync(join(tmpdir(), `durable-proof-${which}-`));
	const db = join(directory, "session.sqlite");
	const effects = join(directory, "effects.log");
	appendFileSync(effects, "");
	try {
		const first = child("run", db, which, effects);
		await first.waitFor("SLOW_START");
		await new Promise((resolve) => setTimeout(resolve, 300));
		first.proc.kill("SIGKILL");
		const killed = await first.exited;
		assert.equal(killed.signal, "SIGKILL", "the first process was killed mid tool");
		const killedAt = Date.now();

		const second = child("resume", db, which, effects);
		const ended = await second.exited;
		assert.equal(ended.code, 0, `resumed process failed:\n${second.lines.join("\n")}`);
		const elapsed = Date.now() - killedAt;

		const submissionOf = (lines) => lines.find((l) => l.startsWith("SUBMISSION "));
		assert.equal(submissionOf(second.lines), submissionOf(first.lines), "the retried submit is the same submission");
		assert.ok(second.lines.includes("SETTLED done"), `the run settled done:\n${second.lines.join("\n")}`);

		const log = readFileSync(effects, "utf8").trim().split("\n");
		if (process.env.PROOF_VERBOSE) console.log(log.join("\n"));
		const count = (text) => log.filter((l) => l.includes(text)).length;
		assert.equal(count("EFFECT write_note"), 1, "write_note, which had finished, ran once");
		if (which === "unsafe") {
			assert.equal(count("slow_step START"), 1, "the interrupted slow_step was not run again");
			assert.equal(count("slow_step END"), 0);
			assert.match(log.find((l) => l.includes("MODEL saw")) ?? "", /was interrupted and may have partially run/, "the model was told");
		} else {
			assert.equal(count("slow_step START"), 2, "a replay-safe slow_step was run again");
			assert.equal(count("slow_step END"), 1);
		}
		console.log(`PASS ${which}: killed in slow_step, resumed and settled done ${elapsed} ms after the kill; ${submissionOf(first.lines)} in both processes; side effects:`);
		for (const line of log) console.log(`  ${line}`);
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
}

if (role === "run" || role === "resume") {
	await agent(role);
} else {
	for (const which of role === "safe" || role === "unsafe" ? [role] : ["unsafe", "safe"]) await orchestrate(which);
}
