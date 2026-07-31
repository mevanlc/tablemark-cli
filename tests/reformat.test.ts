import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { assert, expect, test } from "vitest";

import { execute } from "./helpers.ts";

test("optimizes generated JSON tables to --max-table-width", async () => {
	const input = JSON.stringify([
		{
			name: "Alpha",
			description: "A long description with several words that can wrap"
		},
		{
			name: "A substantially longer name",
			description: "Short description"
		}
	]);
	const { success, stdout } = await execute(
		["-", "--max-table-width", "36", "--wrap-with-gutters"],
		input
	);

	assert(success);
	for (const line of stdout.split("\n").filter(Boolean)) {
		expect(line.length).toBe(36);
	}

	const aliasResult = await execute(["-", "-W", "36", "-G"], input);
	assert(aliasResult.success);
	expect(aliasResult.stdout).toBe(stdout);
});

test("reformats parsed Markdown tables without changing surrounding text", async () => {
	const input = [
		"# Heading",
		"",
		"Keep   this paragraph exactly as it is.",
		"",
		"```md",
		"| This | remains code |",
		"| --- | --- |",
		"```",
		"",
		"|Name|Description|",
		"|-|-|",
		"|Alice|Some fairly long descriptive text for Alice|",
		"|Bob|Short|",
		"",
		"Keep  this ending too."
	].join("\n");
	const { success, stdout } = await execute(
		["-", "--reformat", "--max-table-width", "36"],
		input,
		false,
		true
	);

	assert(success);
	expect(stdout).toContain(
		"# Heading\n\nKeep   this paragraph exactly as it is.\n\n```md\n| This | remains code |\n| --- | --- |\n```\n\n"
	);
	expect(stdout.endsWith("\n\nKeep  this ending too.")).toBe(true);

	const table = stdout.slice(
		stdout.indexOf("| Name"),
		stdout.indexOf("\n\nKeep  this ending")
	);
	for (const line of table.split("\n").filter(Boolean)) {
		expect(line.length).toBe(36);
		expect(line.startsWith("|")).toBe(true);
	}

	const aliasResult = await execute(
		["-", "-r", "-W", "36"],
		input,
		false,
		true
	);
	assert(aliasResult.success);
	expect(aliasResult.stdout).toBe(stdout);
});

test("reformats a Markdown file in place while preserving CRLF", async () => {
	const directory = mkdtempSync(join(tmpdir(), "tablemark-cli-"));
	const inputPath = join(directory, "document.md");
	const input = [
		"Before",
		"",
		"| A | B |",
		"| - | - |",
		"| a long value that wraps | short |",
		"",
		"After"
	].join("\r\n");

	try {
		writeFileSync(inputPath, input, "utf8");
		const { success, stdout } = await execute([
			inputPath,
			"-r",
			"-i",
			"-W",
			"24"
		]);
		const output = readFileSync(inputPath, "utf8");

		assert(success);
		expect(stdout).toBe("");
		expect(output.startsWith("Before\r\n\r\n")).toBe(true);
		expect(output.endsWith("\r\n\r\nAfter")).toBe(true);
		expect(output.replaceAll("\r\n", "")).not.toContain("\n");
		for (const line of output
			.split("\r\n")
			.filter((candidate) => candidate.startsWith("|"))) {
			expect(line.length).toBe(24);
		}
	} finally {
		rmSync(directory, { force: true, recursive: true });
	}
});

test("rejects invalid --in-place combinations", async () => {
	const withoutReformat = await execute(["-", "--in-place"], "{}", true);
	expect(withoutReformat.success).toBe(false);
	expect(withoutReformat.stderr).toContain(
		"Option --in-place requires --reformat"
	);

	const fromStdin = await execute(
		["-", "--reformat", "--in-place"],
		"| A |\n| - |\n| value |",
		true
	);
	expect(fromStdin.success).toBe(false);
	expect(fromStdin.stderr).toContain(
		"Option --in-place requires a file input, not stdin"
	);
});
