// An instruction's registers as name and value. The debugger says what they are, as each CPU has its own.
export function historyRegisters(names: string[] | undefined, item: any): [string, string][] {
    if (names && names.length !== 0 && item.Registers)
        return names.map((name, i) => [name, `\$${(item.Registers[i] ?? "").toLowerCase()}`]);

    // an older debugger, which only has these
    const value = (register: number | undefined) => `\$${register?.toString(16).padStart(2, "0")}`;
    return [["A", value(item.A)], ["X", value(item.X)], ["Y", value(item.Y)], ["SP", value(item.Sp)]];
}

// How wide each register's value is at its widest, so they line up.
export function historyRegisterWidths(names: string[] | undefined, items: any[]): number[] {
    const widths: number[] = [];
    for (const item of items)
        historyRegisters(names, item).forEach(([_, value], i) => widths[i] = Math.max(widths[i] ?? 0, value.length));
    return widths;
}
