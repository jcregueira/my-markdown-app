// @vitest-environment happy-dom

import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error This package does not ship @types/react-dom; the test only
// needs createRoot's render/unmount surface.
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { MarkyCodeBlock } from "./CodeBlockExtension";

type Root = {
	render(children: ReactNode): void;
	unmount(): void;
};

const editors: Editor[] = [];
const roots: Root[] = [];

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
	act(() => {
		for (const root of roots) root.unmount();
	});
	roots.length = 0;
	for (const editor of editors) editor.destroy();
	editors.length = 0;
	document.body.replaceChildren();
});

describe("code block editor extension", () => {
	it("inserts two spaces for Tab inside TypeScript code blocks", () => {
		const editor = createCodeBlockEditor();

		expect(editor.commands.keyboardShortcut("Tab")).toBe(true);

		expect(editor.getJSON().content?.[0]).toMatchObject({
			type: "codeBlock",
			attrs: { language: "ts" },
			content: [{ type: "text", text: "const x = 1;  " }],
		});
	});

	it("deletes a two-space soft-tab segment for TypeScript", () => {
		const editor = createCodeBlockEditor("  const x = 1;", 3);

		expect(editor.commands.keyboardShortcut("Backspace")).toBe(true);

		expect(editor.getJSON().content?.[0]).toMatchObject({
			type: "codeBlock",
			attrs: { language: "ts" },
			content: [{ type: "text", text: "const x = 1;" }],
		});
	});

	it("deletes trailing soft-tab spaces at a tab stop", () => {
		const editor = createCodeBlockEditor("const x = 1;  ", 15);

		expect(editor.commands.keyboardShortcut("Backspace")).toBe(true);

		expect(editor.getJSON().content?.[0]).toMatchObject({
			type: "codeBlock",
			attrs: { language: "ts" },
			content: [{ type: "text", text: "const x = 1;" }],
		});
	});

	it("uses four-space indents for Python code blocks", () => {
		const editor = createCodeBlockEditor("print('ok')", undefined, "python");

		expect(editor.commands.keyboardShortcut("Tab")).toBe(true);

		expect(editor.getJSON().content?.[0]).toMatchObject({
			type: "codeBlock",
			attrs: { language: "python" },
			content: [{ type: "text", text: "print('ok')    " }],
		});
	});
});

describe("code block language picker", () => {
	it("labels a yaml-tagged block as YAML", async () => {
		const editor = await mountCodeBlockEditor("yaml");

		const trigger = languageTrigger(editor);
		expect(trigger?.textContent).toContain("YAML");
	});

	it("offers YAML and tags the block as yaml when it is picked", async () => {
		const editor = await mountCodeBlockEditor(null);

		const trigger = languageTrigger(editor);
		if (!(trigger instanceof HTMLElement)) {
			throw new Error("Missing language trigger");
		}
		expect(trigger.textContent).toContain("Plain text");

		await act(async () => {
			trigger.click();
		});

		const yamlOption = [...document.querySelectorAll("[role=option]")].find(
			(option) => option.textContent === "YAML",
		);
		if (!(yamlOption instanceof HTMLElement)) {
			throw new Error("Missing YAML option in the language picker");
		}

		// Base UI only commits an item that is highlighted by hover and
		// pressed by pointer, so replay that sequence, flushing the hover
		// highlight before the click fires.
		await act(async () => {
			yamlOption.dispatchEvent(new MouseEvent("mousemove", { bubbles: true }));
			await Promise.resolve();
		});
		await act(async () => {
			yamlOption.dispatchEvent(
				new PointerEvent("pointerdown", {
					bubbles: true,
					button: 0,
					pointerId: 1,
					isPrimary: true,
				}),
			);
			yamlOption.dispatchEvent(
				new PointerEvent("pointerup", {
					bubbles: true,
					button: 0,
					pointerId: 1,
					isPrimary: true,
				}),
			);
			yamlOption.click();
			await new Promise((resolve) => window.setTimeout(resolve, 0));
		});

		expect(editor.getJSON().content?.[0]).toMatchObject({
			type: "codeBlock",
			attrs: { language: "yaml" },
		});
	});
});

function createCodeBlockEditor(
	text = "const x = 1;",
	cursorPos?: number,
	language: string | null = "ts",
) {
	const editor = new Editor({
		element: document.createElement("div"),
		extensions: [StarterKit.configure({ codeBlock: false }), MarkyCodeBlock],
		content: {
			type: "doc",
			content: [
				{
					type: "codeBlock",
					attrs: { language },
					content: [{ type: "text", text }],
				},
			],
		},
	});
	editors.push(editor);
	Object.defineProperty(editor, "isFocused", { value: true });
	const codeBlock = editor.state.doc.firstChild;
	if (!codeBlock) throw new Error("Expected code block");
	editor.view.dispatch(
		editor.state.tr.setSelection(
			TextSelection.create(
				editor.state.doc,
				cursorPos ?? codeBlock.nodeSize - 1,
			),
		),
	);
	return editor;
}

async function mountCodeBlockEditor(language: string | null) {
	const editor = createCodeBlockEditor("key: value", undefined, language);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container) as Root;
	roots.push(root);
	await act(async () => {
		root.render(createElement(EditorContent, { editor }));
		// TipTap renders React node views on a microtask after EditorContent
		// mounts, so let the queued work flush before querying the DOM.
		await new Promise((resolve) => window.setTimeout(resolve, 0));
	});
	return editor;
}

function languageTrigger(editor: Editor) {
	return editor.view.dom.querySelector('[aria-label="Code block language"]');
}
