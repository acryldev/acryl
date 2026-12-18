import { spawn, type ChildProcess } from "node:child_process";
import { appendFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { post, tempDir } from "./support.ts";

const cleanup: Array<() => Promise<void> | void> = [];
afterEach(async () => {
	for (const step of cleanup.splice(0).reverse()) await step();
});

const here = import.meta.dirname;

function box(kind: "run" | "resume", dir: string, effects: string): Promise<{ proc: ChildProcess; port: number; exited: Promise<string | null> }> {
	const proc = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", join(here, "box-child.mjs"), kind, dir, effects], { cwd: here, stdio: ["ignore", "pipe", "inherit"] });
	// Windows refuses to unlink a file a running process still holds, so a killed box is waited for before the folder goes
	cleanup.push(async () => {
		if (proc.exitCode !== null || proc.signalCode !== null) return;
		const gone = new Promise((resolve) => proc.once("exit", resolve));
		proc.kill("SIGKILL");
		await gone;
	});
	const exited = new Promise<string | null>((resolve) => proc.on("exit", (_code, signal) => resolve(signal)));
	return new Promise((resolve, reject) => {
		proc.on("exit", () => reject(new Error(`the ${kind} box exited before it listened`)));
		proc.stdout!.on("data", (chunk) => {
			const match = /PORT (\d+)/.exec(String(chunk));
			if (match) resolve({ proc, port: Number(match[1]), exited });
		});
	});
}

const until = async (condition: () => boolean | Promise<boolean>, ms = 15_000): Promise<void> => {
	const deadline = Date.now() + ms;
	while (!(await condition())) {
		if (Date.now() > deadline) throw new Error("timed out");
		await new Promise((resolve) => setTimeout(resolve, 25));
	}
};

test("a box killed in the middle of a tool call resumes through the server: finished work is not repeated, the interrupted tool is not run again, the model is told", async () => {
	const dir = tempDir();
	const effects = join(dir, "effects.log");
	appendFileSync(effects, "");
	cleanup.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 50 }));
	const text = () => readFileSync(effects, "utf8");

	const first = await box("run", dir, effects);
	const submitted = await post(`http://127.0.0.1:${first.port}/sessions/job/submit`, { requestId: "job-1", content: "Write the note, run the slow step, then say FINISHED.", sender: { id: "ana" } });
	expect(submitted.status).toBe(202);
	const { submissionId } = (await submitted.json()) as { submissionId: number };
	await until(() => text().includes("slow_step START"));
	first.proc.kill("SIGKILL");
	expect(await first.exited).toBe("SIGKILL");

	// A second box on the same folder: the killed one's writer lock is gone with it, and the session resumes by itself.
	const second = await box("resume", dir, effects);
	const base = `http://127.0.0.1:${second.port}`;
	const answers = async () => {
		const { entries } = (await (await fetch(`${base}/sessions/job/entries`)).json()) as { entries: Array<{ kind: string; model?: Array<{ role: string; content: unknown }> }> };
		return entries;
	};
	await until(async () => JSON.stringify(await answers()).includes("FINISHED"));
	await until(async () => ((await (await fetch(`${base}/sessions/job`)).json()) as { running: boolean }).running === false);

	const log = text();
	const count = (needle: string) => log.split("\n").filter((line) => line.includes(needle)).length;
	expect(count("EFFECT write_note")).toBe(1);
	expect(count("EFFECT slow_step START")).toBe(1);
	expect(count("EFFECT slow_step END")).toBe(0);
	expect(log).toMatch(/MODEL saw: ".*interrupted and may have partially run/);
	// the pids prove two processes: the side effects all came from the first, the model request from the second
	expect(new Set(log.split("\n").filter((l) => l.includes("EFFECT")).map((l) => l.split(" ")[0])).size).toBe(1);

	// The same requestId after the restart is the same input: no new run (the scripted model has nothing left to say).
	const again = await post(`${base}/sessions/job/submit`, { requestId: "job-1", content: "ignored", sender: { id: "ana" }, wait: true });
	expect(await again.json()).toMatchObject({ submissionId, status: "done" });
	expect((await answers()).filter((e) => e.kind === "chat.mention")).toHaveLength(1);
	second.proc.kill("SIGKILL");
});
