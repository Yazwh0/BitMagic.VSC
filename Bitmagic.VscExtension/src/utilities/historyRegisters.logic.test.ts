import { describe, expect, it } from "vitest";
import { historyRegisters, historyRegisterWidths } from "./historyRegisters";

describe("historyRegisters", () => {
    it("has whatever the CPU has", () => {
        const names = ["A", "B", "E"];
        const items = [{ Registers: ["1234", "12", "0"] }, { Registers: ["34", "12", "1"] }];

        expect(historyRegisters(names, items[0])).toEqual([["A", "$1234"], ["B", "$12"], ["E", "$0"]]);
        expect(historyRegisterWidths(names, items)).toEqual([5, 3, 2]);
    });

    it("has the 65C02's from an older debugger", () =>
        expect(historyRegisters(undefined, { A: 1, X: 0x10, Y: 0xab, Sp: 0xf0 })).toEqual([["A", "$01"], ["X", "$10"], ["Y", "$ab"], ["SP", "$f0"]]));
});
