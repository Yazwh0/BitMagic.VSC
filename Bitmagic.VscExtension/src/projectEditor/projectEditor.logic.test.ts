import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { addItem, minimalChange, moveItem, parseProject, removeItem, setValue } from "./projectEditor.logic";
import { Schema, displayName, enumValues, itemSchema, parseAddressText, parseNumber, parseNumberList, schemaAt } from "./projectEditor.schema";

// the real schema, so the tests catch a generator change that would break the editor
const schema: Schema = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "debugProject.schema.json"), "utf8"));

const value = (text: string) => parseProject(text).value;

describe("enumValues", () => {
    it("has the CPUs for the project, and for a file, where it can be a list too", () => {
        const root = { files: [{ type: "bitmagic" }] };
        expect(enumValues(schema.properties!.cpu)).toContain("WDC65c816");
        expect(enumValues(schemaAt(schema, root, ["files", 0, "cpu"])!)).toContain("WDC65c816");
        expect(enumValues(schemaAt(schema, root, ["files", 0, "filename"])!)).toBeUndefined();
    });
});

describe("setValue", () => {
    it("adds a setting that isn't the default", () => {
        expect(value(setValue('{\n    "source": "main.bmasm"\n}', schema, ["directRun"], true)))
            .toEqual({ source: "main.bmasm", directRun: true });
    });

    it("takes a setting out when it's set back to the default", () => {
        expect(setValue('{\n    "source": "main.bmasm",\n    "directRun": true\n}', schema, ["directRun"], false))
            .toBe('{\n    "source": "main.bmasm"\n}');
    });

    it("doesn't write a default that isn't in the file", () => {
        const text = '{\n    "source": "main.bmasm"\n}';
        expect(setValue(text, schema, ["autobootRun"], true)).toBe(text);
    });

    it("writes false where the default is true", () => {
        expect(value(setValue("{}", schema, ["autobootRun"], false))).toEqual({ autobootRun: false });
    });

    it("compares lists with their default", () => {
        const names = schema.properties!.romBankNames.default;
        expect(value(setValue('{ "romBankNames": ["A"] }', schema, ["romBankNames"], names))).toEqual({});
    });

    it("removes a setting when given undefined", () => {
        expect(value(setValue('{ "rtc": "stopped" }', schema, ["rtc"], undefined))).toEqual({});
    });

    it("keeps comments and trailing commas", () => {
        const text = '{\n    // the main file\n    "source": "main.bmasm",\n    "wifi": true,\n}';
        const result = setValue(text, schema, ["wifi"], false);
        expect(result).toContain("// the main file");
        expect(value(result)).toEqual({ source: "main.bmasm" });
    });

    it("keeps settings it doesn't know about", () => {
        expect(value(setValue('{ "somethingNew": 1 }', schema, ["wifi"], true))).toEqual({ somethingNew: 1, wifi: true });
    });

    it("uses the key as spelt in the file", () => {
        const result = setValue('{ "SdCardFinalOutput": "a.bin" }', schema, ["sdCardFinalOutput"], "b.bin");
        expect(value(result)).toEqual({ SdCardFinalOutput: "b.bin" });
    });

    it("removes a key spelt differently in the file", () => {
        expect(value(setValue('{ "DirectRun": true }', schema, ["directRun"], false))).toEqual({});
    });

    it("creates a section for a nested setting", () => {
        expect(value(setValue("{}", schema, ["compileOptions", "rebuild"], true))).toEqual({ compileOptions: { rebuild: true } });
    });

    it("takes out a section left empty", () => {
        expect(value(setValue('{ "compileOptions": { "rebuild": true } }', schema, ["compileOptions", "rebuild"], false))).toEqual({});
    });

    it("treats a bin folder of bin as the default, as no compileOptions is", () => {
        expect(value(setValue('{ "compileOptions": { "binFolder": "Bin" } }', schema, ["compileOptions", "binFolder"], "bin"))).toEqual({});
    });

    it("keeps a section with other settings in it", () => {
        expect(value(setValue('{ "compileOptions": { "rebuild": true, "binFolder": "Bin" } }', schema, ["compileOptions", "rebuild"], false)))
            .toEqual({ compileOptions: { binFolder: "Bin" } });
    });

    it("edits a setting in a list item", () => {
        const text = '{ "symbols": [ { "symbols": "a.sym" } ] }';
        expect(value(setValue(text, schema, ["symbols", 0, "romBank"], 3))).toEqual({ symbols: [{ symbols: "a.sym", romBank: 3 }] });
    });

    it("keeps a list item when its last setting goes back to the default", () => {
        const text = '{ "sdCardFiles": [ { "allowOverwrite": false } ] }';
        expect(value(setValue(text, schema, ["sdCardFiles", 0, "allowOverwrite"], true))).toEqual({ sdCardFiles: [{}] });
    });

    it("uses the right kind of 'files' entry for defaults", () => {
        const text = '{ "files": [ { "type": "cc65", "debugFile": "a.dbg" } ] }';
        expect(value(setValue(text, schema, ["files", 0, "debugFile"], ""))).toEqual({ files: [{ type: "cc65" }] });
    });

    it("writes a window position of 0, which isn't the same as no position", () => {
        expect(value(setValue("{}", schema, ["windowPosition", "x"], 0))).toEqual({ windowPosition: { x: 0 } });
    });

    it("works on an empty file", () => {
        expect(value(setValue("", schema, ["wifi"], true))).toEqual({ wifi: true });
    });

    it("indents new settings like the file", () => {
        expect(setValue('{\n\t"wifi": true\n}', schema, ["muteAudio"], true)).toBe('{\n\t"wifi": true,\n\t"muteAudio": true\n}');
    });
});

describe("lists", () => {
    it("adds an item, creating the list", () => {
        expect(value(addItem("{}", ["sdCardFiles"], { source: "a.prg" }))).toEqual({ sdCardFiles: [{ source: "a.prg" }] });
    });

    it("adds an item to the end", () => {
        expect(value(addItem('{ "breakpoints": [1] }', ["breakpoints"], 2))).toEqual({ breakpoints: [1, 2] });
    });

    it("removes an item", () => {
        expect(value(removeItem('{ "breakpoints": [1, 2, 3] }', schema, ["breakpoints"], 1))).toEqual({ breakpoints: [1, 3] });
    });

    it("removes the list with its last item", () => {
        expect(value(removeItem('{ "wifi": true, "breakpoints": [1] }', schema, ["breakpoints"], 0))).toEqual({ wifi: true });
    });

    it("moves an item", () => {
        expect(value(moveItem('{ "breakpoints": [1, 2, 3] }', ["breakpoints"], 2, -1))).toEqual({ breakpoints: [1, 3, 2] });
        expect(value(moveItem('{ "breakpoints": [1, 2, 3] }', ["breakpoints"], 0, 1))).toEqual({ breakpoints: [2, 1, 3] });
    });

    it("ignores moves off the end", () => {
        const text = '{ "breakpoints": [1, 2] }';
        expect(moveItem(text, ["breakpoints"], 1, 1)).toBe(text);
    });
});

describe("schema helpers", () => {
    it("picks the kind of 'files' entry by type, ignoring case", () => {
        expect(itemSchema(schema.properties!.files, { type: "CC65" })?.title).toBe("cc65");
        expect(itemSchema(schema.properties!.files, { type: "other" })).toBeUndefined();
    });

    it("finds the schema for a nested setting", () => {
        expect(schemaAt(schema, {}, ["compileOptions", "rebuild"])?.type).toBe("boolean");
    });

    it("names settings for display", () => {
        expect(displayName("sdCardFinalOutput")).toBe("SD Card Final Output");
        expect(displayName("romBankNames")).toBe("ROM Bank Names");
        expect(displayName("nvRam")).toBe("NV RAM");
    });

    it("reads numbers as typed", () => {
        expect(parseNumber("$c000", true)).toBe(0xc000);
        expect(parseNumber("0xFF", true)).toBe(255);
        expect(parseNumber("%101", true)).toBe(5);
        expect(parseNumber("-1", true)).toBe(-1);
        expect(parseNumber("1.5", true)).toBeUndefined();
        expect(parseNumber("1.5", false)).toBe(1.5);
        expect(parseNumber("abc", true)).toBeUndefined();
    });

    it("reads lists of numbers", () => {
        expect(parseNumberList("13, $0a 0x20\n1")).toEqual([13, 10, 32, 1]);
        expect(parseNumberList("1, x")).toBeUndefined();
    });
});

describe("parseAddressText", () => {
    const range = schema.properties!.symbols.items!.properties!.rangeDefinitions.items!.properties!.start;
    const romAddress = schema.properties!.romSource.items!.properties!.address;

    it("writes jump table addresses as 0x hex, however they're typed", () => {
        expect(parseAddressText("$febd", range).value).toBe("0xFEBD");
        expect(parseAddressText("0xfebd", range).value).toBe("0xFEBD");
        expect(parseAddressText("65213", range).value).toBe("0xFEBD");
        expect(parseAddressText("febd", range).value).toBe("0xFEBD");
    });

    it("rejects jump table addresses that aren't numbers", () => {
        expect(parseAddressText("start", range).error).toBeDefined();
    });

    it("writes ROM addresses as numbers, keeping expressions", () => {
        expect(parseAddressText("$c000", romAddress).value).toBe(0xc000);
        expect(parseAddressText("0xc000", romAddress).value).toBe(0xc000);
        expect(parseAddressText("49152 + 16", romAddress).value).toBe("49152 + 16");
    });

    it("clears the setting when empty", () => {
        expect(parseAddressText("  ", range)).toEqual({ value: undefined });
    });
});

describe("minimalChange", () => {
    it("replaces only what changed", () => {
        expect(minimalChange('{ "a": 1 }', '{ "a": 22 }')).toEqual({ offset: 7, length: 1, text: "22" });
    });

    it("is undefined when nothing changed", () => {
        expect(minimalChange("abc", "abc")).toBeUndefined();
    });
});
