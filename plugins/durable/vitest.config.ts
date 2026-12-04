import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		environment: "node",
		// The hang guard of a case and of a hook, as upstream's: no case races the machine's speed with a deadline of its
		// own (a restart case failed under a loaded machine with nothing wrong).
		testTimeout: 120_000,
		hookTimeout: 120_000,
		exclude: [...configDefaults.exclude, "lib/**"],
		// The second prints the waits a failed case was stuck in.
		setupFiles: ["./test/setup-document-retention.ts", "./test/pending-setup.ts"],
	},
});
