import * as vscode from "vscode";
import * as fs from "fs";
import * as path from "path";
import { getNonce } from "../utilities/getNonce";
import { getUri } from "../utilities/getUri";
import { addItem, minimalChange, moveItem, parseProject, removeItem, setValue } from "./projectEditor.logic";
import { JsonPath, Schema, getAt } from "./projectEditor.schema";

// Messages from the webview
type WebviewMessage =
    | { command: "ready" }
    | { command: "set", path: JsonPath, value?: unknown }
    | { command: "addItem", path: JsonPath, item: unknown }
    | { command: "removeItem", path: JsonPath, index: number }
    | { command: "moveItem", path: JsonPath, index: number, direction: number }
    | { command: "browse", path: JsonPath, kind: "file" | "folder", filters: string[] }
    | { command: "openJson" };

/**
 * A settings page for project.json, built from debugProject.schema.json. It edits the text document,
 * so undo, saving and source control work as they do in the text editor, which can be open alongside.
 */
export class ProjectEditorProvider implements vscode.CustomTextEditorProvider {

    public static readonly viewType = "bitmagic.projectEditor";

    private _schema: Schema | undefined;

    public static activate(context: vscode.ExtensionContext) {
        const provider = new ProjectEditorProvider(context);

        context.subscriptions.push(
            vscode.window.registerCustomEditorProvider(ProjectEditorProvider.viewType, provider, {
                webviewOptions: { retainContextWhenHidden: true }
            }),
            vscode.commands.registerCommand("bitmagic.openProjectSettings", async (uri?: vscode.Uri) => {
                const target = uri instanceof vscode.Uri ? uri : await ProjectEditorProvider._findProject();
                if (target)
                    vscode.commands.executeCommand("vscode.openWith", target, ProjectEditorProvider.viewType);
            }),
            // a link at the top of project.json, so the settings page can be found from the file
            vscode.languages.registerCodeLensProvider({ scheme: "file", pattern: "**/project.json" }, {
                provideCodeLenses: document => [
                    new vscode.CodeLens(new vscode.Range(0, 0, 0, 0), {
                        title: "$(settings-gear) Open Project Settings",
                        tooltip: "Edit this file with the BitMagic settings page",
                        command: "bitmagic.openProjectSettings",
                        arguments: [document.uri]
                    })
                ]
            }),
            vscode.commands.registerCommand("bitmagic.openProjectJson", (uri?: vscode.Uri) => {
                const target = uri instanceof vscode.Uri ? uri : ProjectEditorProvider._activeUri();
                if (target)
                    vscode.commands.executeCommand("vscode.openWith", target, "default");
            })
        );
    }

    private constructor(private readonly _context: vscode.ExtensionContext) { }

    private static _activeUri(): vscode.Uri | undefined {
        const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
        if (input instanceof vscode.TabInputText || input instanceof vscode.TabInputCustom)
            return input.uri;
        return vscode.window.activeTextEditor?.document.uri;
    }

    /** The open project.json, or one in the workspace, asking which if there's more than one. */
    private static async _findProject(): Promise<vscode.Uri | undefined> {
        const active = ProjectEditorProvider._activeUri();
        if (active && active.path.toLowerCase().endsWith("/project.json"))
            return active;

        const found = await vscode.workspace.findFiles("**/project.json", "**/{node_modules,bin,obj}/**", 50);
        if (found.length === 0) {
            vscode.window.showInformationMessage("There's no project.json in the workspace. Create a project first.");
            return undefined;
        }

        if (found.length === 1)
            return found[0];

        const picked = await vscode.window.showQuickPick(
            found.map(uri => ({ label: vscode.workspace.asRelativePath(uri), uri })).sort((a, b) => a.label.localeCompare(b.label)),
            { placeHolder: "Which project?" });
        return picked?.uri;
    }

    private _loadSchema(): Schema {
        if (!this._schema) {
            const file = vscode.Uri.joinPath(this._context.extensionUri, "debugProject.schema.json").fsPath;
            this._schema = JSON.parse(fs.readFileSync(file, "utf8")) as Schema;
        }
        return this._schema;
    }

    public resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel): void {
        const webview = panel.webview;
        webview.options = { enableScripts: true };
        webview.html = this._getWebviewContent(webview);

        const schema = this._loadSchema();

        const update = () => {
            const parsed = parseProject(document.getText());
            webview.postMessage({
                command: "update",
                schema,
                value: parsed.value,
                error: parsed.error,
                fileName: path.basename(document.uri.fsPath),
            });
        };

        const changes = vscode.workspace.onDidChangeTextDocument(e => {
            if (e.document.uri.toString() === document.uri.toString() && e.contentChanges.length > 0)
                update();
        });
        panel.onDidDispose(() => changes.dispose());

        webview.onDidReceiveMessage(async (message: WebviewMessage) => {
            switch (message.command) {
                case "ready":
                    update();
                    return;
                case "set":
                    await this._change(document, text => setValue(text, schema, message.path, message.value));
                    return;
                case "addItem":
                    await this._change(document, text => addItem(text, message.path, message.item));
                    return;
                case "removeItem":
                    await this._change(document, text => removeItem(text, schema, message.path, message.index));
                    return;
                case "moveItem":
                    await this._change(document, text => moveItem(text, message.path, message.index, message.direction));
                    return;
                case "browse":
                    await this._browse(document, schema, message.path, message.kind, message.filters);
                    return;
                case "openJson":
                    await vscode.commands.executeCommand("vscode.openWith", document.uri, "default", vscode.ViewColumn.Beside);
                    return;
            }
        });
    }

    private async _change(document: vscode.TextDocument, change: (text: string) => string) {
        const text = document.getText();
        if (parseProject(text).error)
            return; // never write over a file that doesn't parse

        const edit = minimalChange(text, change(text));
        if (!edit)
            return;

        const workspaceEdit = new vscode.WorkspaceEdit();
        workspaceEdit.replace(document.uri, new vscode.Range(document.positionAt(edit.offset), document.positionAt(edit.offset + edit.length)), edit.text);
        await vscode.workspace.applyEdit(workspaceEdit);
    }

    /**
     * Paths are relative to the folder the debugger resolves them from: basePath if it's set, otherwise
     * the workspace folder. Ones on another drive stay absolute.
     */
    private _baseFolder(document: vscode.TextDocument): string {
        const workspace = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath ?? path.dirname(document.uri.fsPath);
        const basePath = getAt(parseProject(document.getText()).value, ["basePath"]);

        if (typeof basePath === "string" && basePath.trim().length > 0)
            return path.resolve(workspace, basePath);

        return workspace;
    }

    private async _browse(document: vscode.TextDocument, schema: Schema, settingPath: JsonPath, kind: "file" | "folder", filters: string[]) {
        const baseFolder = this._baseFolder(document);
        const current = getAt(parseProject(document.getText()).value, settingPath);
        const start = typeof current === "string" && current.length > 0 && !current.includes("*")
            ? path.resolve(baseFolder, current)
            : baseFolder;

        const result = await vscode.window.showOpenDialog({
            canSelectFiles: kind === "file",
            canSelectFolders: kind === "folder",
            canSelectMany: false,
            defaultUri: vscode.Uri.file(fs.existsSync(start) ? start : baseFolder),
            filters: kind === "file" && filters.length > 0
                ? { "Suggested": filters, "All files": ["*"] }
                : undefined,
        });

        if (!result || result.length === 0)
            return;

        const chosen = result[0].fsPath;
        let relative = path.relative(baseFolder, chosen);
        if (path.isAbsolute(relative))
            relative = chosen; // another drive
        relative = relative.length === 0 ? "." : relative.split(path.sep).join("/");

        await this._change(document, text => setValue(text, schema, settingPath, relative));
    }

    private _getWebviewContent(webview: vscode.Webview) {
        const extensionUri = this._context.extensionUri;
        const scriptUri = getUri(webview, extensionUri, ["out", "projectEditor.webview.js"]);
        const styleUri = getUri(webview, extensionUri, ["out", "projectEditor.css"]);
        const codiconsUri = getUri(webview, extensionUri, ["out", "codicon.css"]);
        const nonce = getNonce();

        return /*html*/ `<!DOCTYPE html>
        <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <meta http-equiv="Content-Security-Policy" content="default-src 'none'; font-src ${webview.cspSource}; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
                <title>Project Settings</title>
                <link rel="stylesheet" href="${codiconsUri}">
                <link rel="stylesheet" href="${styleUri}">
            </head>
            <body>
                <div id="app"></div>
                <script type="module" nonce="${nonce}" src="${scriptUri}"></script>
            </body>
        </html>`;
    }
}
