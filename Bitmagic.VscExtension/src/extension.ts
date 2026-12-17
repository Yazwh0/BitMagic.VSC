'use strict';

import * as vscode from 'vscode';
import * as Net from 'net';
import AutoUpdater from './autoUpdater';
import { platform, version } from 'os';
import BitMagicDebugAdaptorTrackerFactory from './debugTracker';
import DotNetInstaller from './dotnetinstaller';
import EmulatorDownloader from './emulatorDownloader';
import path = require('path');
import Constants from './constants';
import { LayerView } from './layerView/layerView';
import { provideVSCodeDesignSystem, vsCodeButton } from "@vscode/webview-ui-toolkit";
import { MemoryAccessView } from './memoryAccessView/memoryAccessView';
import { MemoryView } from './memoryView/memoryView';
import { HistoryView } from './historyView/historyView';
import { SpriteView } from './spriteView/spriteView';
import * as fs from 'fs';
import { LanguageClient, LanguageClientOptions, ServerOptions, TransportKind, RevealOutputChannelOn } from 'vscode-languageclient/node';
import * as cp from 'child_process';
import getPort from 'get-port';
import { Console } from 'console';
import { GeneratedFileDocumentProvider } from './generatedFiles';
import { CpuProfilerView } from './cpuProfilerView/cpuProfilerView';
import { FrameControlView } from './frameControlView/frameControlView';
import { ProjectEditorProvider } from './projectEditor/projectEditor';
import { registerLmTools } from './lmTools';
import { registerVideoRecording } from './videoRecording';
import { findHoverExpression } from './hoverText.logic';

const bmOutput = vscode.window.createOutputChannel("BitMagic");

var _dni: DotNetInstaller;
var _startOfficialEmulator = false;

let lspClient: LanguageClient;
let serverProcess: cp.ChildProcess;
// how long to keep trying to connect to a newly started X16D's LSP port
const lspConnectTimeout = 30000;
let lspDapPort: number | undefined;
let lspQueryPort: number | undefined;

const connectionInfoFileName = 'bitmagic-debug-session.json';

// Lets X16M (or anything else outside the extension host) find the shared process's
// --queryport without a VS Code API - see BitMagic.X16MCP's SessionTools.attach_to_session.
function writeConnectionInfoFile(queryPort: number, pid: number | undefined) {
	const folder = vscode.workspace.workspaceFolders?.[0];
	if (!folder)
		return;

	try {
		const dotVscode = path.join(folder.uri.fsPath, '.vscode');
		if (!fs.existsSync(dotVscode))
			fs.mkdirSync(dotVscode);

		fs.writeFileSync(path.join(dotVscode, connectionInfoFileName), JSON.stringify({
			host: 'localhost',
			queryPort,
			pid,
			updatedAt: new Date().toISOString()
		}, null, 2));
	} catch (e: any) {
		bmOutput.appendLine(`Could not write connection info file: ${e.message ?? e}`);
	}
}

function deleteConnectionInfoFile() {
	const folder = vscode.workspace.workspaceFolders?.[0];
	if (!folder)
		return;

	try {
		const filePath = path.join(folder.uri.fsPath, '.vscode', connectionInfoFileName);
		if (fs.existsSync(filePath))
			fs.unlinkSync(filePath);
	} catch { /* best-effort */ }
}

export function activate(context: vscode.ExtensionContext) {
	bmOutput.appendLine("BitMagic Activated!");

	//provideVSCodeDesignSystem().register(vsCodeButton());

	context.subscriptions.push(vscode.debug.registerDebugAdapterDescriptorFactory('bmasm', new BitMagicDebugAdapterServerDescriptorFactory()));

	registerLmTools(context);
	registerVideoRecording(context);

	// the debugger's hover: evaluate the name under the cursor, or the operand or expression around it
	context.subscriptions.push(vscode.languages.registerEvaluatableExpressionProvider('bmasm', {
		provideEvaluatableExpression(document, position) {
			const found = findHoverExpression(document.lineAt(position.line).text, position.character);
			if (!found)
				return undefined;

			return new vscode.EvaluatableExpression(new vscode.Range(position.line, found.start, position.line, found.end), found.expression);
		}
	}));

	context.subscriptions.push(vscode.commands.registerCommand('extension.bmasm-debug.getProgramName', config => {
		return vscode.window.showInputBox({
			placeHolder: "Please enter the name of a file which can be debugged in the workspace folder. Eg main.bmasm, or project.json",
			value: "main.bmasm"
		});
	}));

	context.subscriptions.push(

		// vscode.commands.registerCommand('extension.bmasm-debug.debugEditorContents', (resource: vscode.Uri) => {
		// 	let targetResource = resource;

		// 	_startOfficialEmulator = false;

		// 	if (!targetResource && vscode.window.activeTextEditor) {
		// 		targetResource = vscode.window.activeTextEditor.document.uri;
		// 	}

		// 	if (targetResource) {
		// 		vscode.debug.startDebugging(undefined, {
		// 			type: 'bmasm',
		// 			name: 'Debug File',
		// 			request: 'launch',
		// 			program: targetResource.fsPath,
		// 			stopOnEntry: true
		// 		});
		// 	}
		// }),

		// vscode.commands.registerCommand('extension.bmasm-debug.runEditorContents', (resource: vscode.Uri) => {
		// 	let targetResource = resource;

		// 	_startOfficialEmulator = false;

		// 	if (!targetResource && vscode.window.activeTextEditor) {
		// 		targetResource = vscode.window.activeTextEditor.document.uri;
		// 	}

		// 	if (targetResource) {
		// 		vscode.debug.startDebugging(undefined, {
		// 			type: 'bmasm',
		// 			name: 'Run File',
		// 			request: 'launch',
		// 			program: targetResource.fsPath
		// 		},
		// 			{ noDebug: true }
		// 		);
		// 	}
		// }),

		vscode.commands.registerCommand('extension.bmasm-debug.runInOfficialEmulator', (resource: vscode.Uri) => {
			_startOfficialEmulator = true;
			vscode.commands.executeCommand('workbench.action.debug.start')
		})
	);

	let UpdateBitMagic = false;
	let UpdateOfficialEmulator = false;

	vscode.workspace.onDidChangeConfiguration(evt => {
		var startUpdater = false;
		if (evt.affectsConfiguration(Constants.SettingsUseDevelop)) {
			UpdateBitMagic = true;
			startUpdater = true;
		}

		if (evt.affectsConfiguration(Constants.SettingsAutoUpdate)) {
			UpdateBitMagic = true;
			startUpdater = true;
		}

		if (evt.affectsConfiguration(Constants.SettingsUseOwnDotnet)) {
			UpdateBitMagic = true;
			startUpdater = true;
		}

		if (evt.affectsConfiguration(Constants.SettingsEmulatorVersion)) {
			UpdateOfficialEmulator = true;
			startUpdater = true;
		}

		if (evt.affectsConfiguration(Constants.SettingsDownloadEmulator)) {
			UpdateOfficialEmulator = true;
			startUpdater = true;
		}

		if (startUpdater) {
			setTimeout(() => {
				if (UpdateBitMagic) {
					new AutoUpdater().CheckForUpdate(context, bmOutput, _dni);
					UpdateBitMagic = false;
				}

				if (UpdateOfficialEmulator) {
					new EmulatorDownloader().CheckEmulator(context, bmOutput);
					UpdateOfficialEmulator = false;
				}
			}, 5000); // 5 second debounce
		}
	});

	// Debug tracker for compilation errors
	vscode.debug.registerDebugAdapterTrackerFactory('bmasm', new BitMagicDebugAdaptorTrackerFactory(bmOutput));

	// Action Replay
	LayerView.activate(context);
	MemoryAccessView.activate(context);
	MemoryView.activate(context);
	HistoryView.activate(context);
	SpriteView.activate(context);
	CpuProfilerView.activate(context);
	FrameControlView.activate(context);
	ProjectEditorProvider.activate(context);

	// boilerplate

	context.subscriptions.push(vscode.commands.registerCommand('boilerplate.createProject', createBoilerplate));


	// Visualiser
	// vscode.window.registerTreeDataProvider('x16-visualiser', new VisualiserTree())
	// vscode.commands.registerCommand('x16-visualiser.view_bitmap', (i) => {
	// 	vscode.window.showInformationMessage("Bitmap!");
	// })
	// vscode.commands.registerCommand('x16-visualiser.view_tilemap', (i) => {
	// 	vscode.window.showInformationMessage("Tilemap!");
	// })
	// vscode.commands.registerCommand('x16-visualiser.view_tiles', (i) => {
	// 	vscode.window.showInformationMessage("Tiles!");
	// })
	// vscode.commands.registerCommand('x16-visualiser.view_sprites', (i) => {
	// 	vscode.window.showInformationMessage("Sprites!");
	// })
	// vscode.commands.registerCommand('x16-visualiser.view_palette', (i) => {
	// 	vscode.debug.activeDebugSession?.customRequest("bm_palette").then(i => {


	// 	});
	// 	vscode.window.showInformationMessage("Palette!");
	// })

	// PaletteViewProvider.activate(context);

	_dni = new DotNetInstaller();
	// first check that we have the framework installed
	new AutoUpdater().CheckForUpdate(context, bmOutput, _dni).then(async _ => {
		new EmulatorDownloader().CheckEmulator(context, bmOutput);

		// LSP
		await startLsp();

		vscode.workspace.registerTextDocumentContentProvider('bitmagic', new GeneratedFileDocumentProvider(lspClient));

		vscode.commands.registerCommand('bitmagic.openpreview', async (i) => {
			const filename = path.basename(i.path).replace(".bmasm", ".generated.bmasm");

			const uri = vscode.Uri.parse(`bitmagic:/generated/${filename}`);
			const doc = await vscode.workspace.openTextDocument(uri);
			const editor = await vscode.window.showTextDocument(doc);

			// lspClient.sendRequest("bitmagic/preview", { Filename: i.path}).then(i => {
			// 	console.log(i);
			// });
		})
	});
}

async function startLsp() {

	const settingsLocalDebugging = Constants.SettingsLocalDebugger;
	const settingsLspPortNumber = Constants.SettingsDebuggerLspPort;

	const clientOptions: LanguageClientOptions = {
		documentSelector: [{ scheme: 'file', language: 'bmasm' }, { scheme: 'file', pattern: '**/project.json' }],
		revealOutputChannelOn: RevealOutputChannelOn.Error,
		synchronize: {
			fileEvents: [
				vscode.workspace.createFileSystemWatcher('**/*.bmasm'),
				vscode.workspace.createFileSystemWatcher('**/project.json')
			]
		},
		// Debug sessions can crash the shared process far more often than editing does
		// (see bitMagic.debugger.useLspProcessForDebugging), so be more forgiving than the
		// client's default of 4 restarts within a rolling 3-minute window.
		connectionOptions: {
			maxRestartCount: 10
		}
	};

	const config = vscode.workspace.getConfiguration();
	let localDebugging = config.get(settingsLocalDebugging, false);
	let serverOptions: ServerOptions;

	if (localDebugging) {
		const portNumber = config.get(settingsLspPortNumber, 2564);
		const connectionInfo = { port: portNumber, host: 'localhost' };

		serverOptions = () => {
			const socket = Net.connect(connectionInfo);
			const result = {
				reader: socket,
				writer: socket
			};
			bmOutput.appendLine(`Starting debug LSP server.`);
			return Promise.resolve(result);
		};
	}
	else {
		let debuggerLocation = BitmagicExecutableFinder.GetExecutable(_dni, []);

		if (!debuggerLocation || !debuggerLocation.location || !fs.existsSync(debuggerLocation?.location)) {
			bmOutput.appendLine(`File not found: '${debuggerLocation?.location}', LSP server not started.`);
			bmOutput.show();
			return;
		}
		else {
			serverOptions = async () => {
				// Fresh ports on every start, including the LanguageClient's own automatic restarts:
				// the previous X16D can still be holding the last ones, and reusing them makes the
				// new one fail to listen.
				const lspPort = await getPort();
				const dapPort = await getPort();
				const queryPort = await getPort();

				const executable = BitmagicExecutableFinder.GetExecutable(_dni, ['--lspport', lspPort.toString(), '--dapport', dapPort.toString(), '--queryport', queryPort.toString()]);

				if (!executable || !executable.location)
					throw new Error('BitMagic debugger not found, LSP server not started.');

				// The client restarts the server when it can't connect, which can be while the last
				// X16D is still starting; stop that one rather than leave it running unused.
				if (serverProcess && serverProcess.exitCode === null && serverProcess.signalCode === null)
					serverProcess.kill();

				return new Promise((resolve, reject) => {
					bmOutput.appendLine(`Starting debug LSP server: ${executable.location} ${executable.args.join(' ')}`);
					const child = cp.spawn(executable.location, executable.args, { stdio: ['pipe', 'pipe', 'pipe'], cwd: path.dirname(executable.location) });
					serverProcess = child;
					// Shared with BitMagicDebugAdapterServerDescriptorFactory: this is the DAP port
					// debug sessions can attach to instead of spawning their own process. Re-set on
					// every (re)start, including the LanguageClient's own automatic restarts.
					lspDapPort = dapPort;
					lspQueryPort = queryPort;
					writeConnectionInfoFile(queryPort, child.pid);
					// Drain the child's console output; otherwise it's invisible and the
					// pipe buffer can eventually stall X16D.
					child.stdout?.on('data', d => bmOutput.append(d.toString()));
					child.stderr?.on('data', d => bmOutput.append(d.toString()));
					child.on('exit', code => {
						// a previous X16D can exit after a restart has started its replacement;
						// only clear the connection details if they're still this process's
						if (serverProcess === child) {
							lspDapPort = undefined;
							lspQueryPort = undefined;
							deleteConnectionInfoFile();
						}
						bmOutput.appendLine(`LSP server exited (${code}).`);
					});
					// X16D can take a few seconds to start listening, eg on its first run after being
					// downloaded while it's scanned, so keep trying rather than wait a fixed time.
					const connectionInfo = { port: lspPort, host: 'localhost' };
					const started = Date.now();
					const connect = () => {
						if (child.exitCode !== null || child.signalCode !== null) {
							reject(new Error(`The LSP server exited (${child.exitCode ?? child.signalCode}) before it started listening.`));
							return;
						}

						const socket = Net.connect(connectionInfo);
						const failed = () => {
							socket.destroy();
							if (Date.now() - started > lspConnectTimeout)
								reject(new Error(`Couldn't connect to the LSP server on port ${lspPort} within ${lspConnectTimeout / 1000} seconds.`));
							else
								setTimeout(connect, 250);
						};

						socket.once('error', failed);
						socket.once('connect', () => {
							socket.off('error', failed);
							resolve({ reader: socket, writer: socket });
						});
					};
					setTimeout(connect, 250);
				});
			};
		}
	}

	lspClient = new LanguageClient('bmasm-lsp', 'BMASM Language Server', serverOptions, clientOptions);

	lspClient.start();

	// lspClient.onNotification('bitmagic/generatedchange', (params: GeneratedFileChangesParameters) => {
	// 	console.log(params);
	// });
}

async function createBoilerplate() {
	const folderUri = await vscode.window.showOpenDialog({
		canSelectFolders: true,
		openLabel: 'Select folder for boilerplate'
	});

	if (!folderUri || folderUri.length === 0) {
		vscode.window.showErrorMessage('No folder selected');
		return;
	}

	const basePath = folderUri[0].fsPath;

	const folders = ['.vscode', 'src', 'bin', 'app'];
	const files = {
		'src/main.bmasm': 'import BM="bm.bmasm";\n\nBM.X16Header();\n\tnop\n\n; your code here\n\n\tstp\n.loop:\n\tjmp -loop\n',
		'project.json': JSON.stringify({
			files: [{ type: "bitmagic", filename: "src/main.bmasm" }],
			outputFolder: "app",
			memoryFillValue: 192,
			windowScale: 2,
			compileOptions: {
				displaySegments: true
			},
			sdCardFiles: []
		}, null, 2),
		'.vscode/launch.json': JSON.stringify({
			version: "0.2.0",
			configurations: [
				{
					type: "bmasm",
					request: "launch",
					name: "Debug Application",
					program: "${workspaceFolder}/project.json",
					stopOnEntry: false,
					debugArgs: [],
					cwd: "${workspaceRoot}"
				}]
		}, null, 2),
		// VSCode offers to install these when the project is opened without them
		'.vscode/extensions.json': JSON.stringify({
			recommendations: [
				"yazwh0.bitmagic",
				"yazwh0.bitmagic-x16documentation"
			]
		}, null, 2),
		".gitignore": "bin/\napp/\n"
	};

	folders.forEach(folder => {
		fs.mkdirSync(path.join(basePath, folder), { recursive: true });
	});

	for (const [filename, content] of Object.entries(files)) {
		fs.writeFileSync(path.join(basePath, filename), content);
	}

	const uri = vscode.Uri.file(basePath);
	await vscode.commands.executeCommand('vscode.openFolder', uri, true);
}

class BitmagicExecutableFinder {
	private static readonly settingsAlternativeDebugger = Constants.SettingsAlternativeDebugger;
	private static readonly settingsDebugger = Constants.SettingsDebuggerPath;
	private static readonly settingsEmulatorLocation = Constants.SettingsEmulatorLocation;
	private static readonly settingsCustomEmulatorLocation = Constants.SettingsCustomEmulatorLocation;
	private static readonly settingsUseOwnDotnet = Constants.SettingsUseOwnDotnet;

	public static GetExecutable(dni: DotNetInstaller, extraParameters: string[] | undefined): ExecutableLocation | undefined {
		const config = vscode.workspace.getConfiguration();
		const os = platform();

		const exeExtension = os == 'win32' ? 'X16D.exe' : 'X16D';
		var debuggerTarget = config.get(this.settingsAlternativeDebugger, '');

		if (!debuggerTarget)
			debuggerTarget = config.get(this.settingsDebugger, '');

		if (!debuggerTarget.endsWith(path.sep))
			debuggerTarget += path.sep;

		if (debuggerTarget)
			return this.GetExecutableLocation(debuggerTarget + exeExtension, dni, extraParameters);

		debuggerTarget = config.get(this.settingsDebugger, '');

		if (debuggerTarget)
			return this.GetExecutableLocation(debuggerTarget + exeExtension, dni, extraParameters);

		return undefined;
	}

	private static GetExecutableLocation(debuggerLocation: string, dni: DotNetInstaller, extraParameters: string[] | undefined): ExecutableLocation {
		const config = vscode.workspace.getConfiguration();
		const _useOwnDotnet = config.get(this.settingsUseOwnDotnet, false);
		var emulatorLocation = config.get(this.settingsCustomEmulatorLocation, "");

		if (!emulatorLocation) {
			emulatorLocation = config.get(this.settingsEmulatorLocation, "");
		}

		let args: string[] = [];

		if (_useOwnDotnet) {
			args.push(debuggerLocation.replace('.exe', '') + '.dll');
		}

		if (emulatorLocation) {
			args.push(`--officialEmulator`);
			args.push(emulatorLocation)
		}

		if (_startOfficialEmulator) {
			args.push("--runInOfficialEmulator");
			_startOfficialEmulator = false;
		}

		if (extraParameters) {
			args.push(...extraParameters);
		}

		const location = _useOwnDotnet ? dni.Location : debuggerLocation;

		return new ExecutableLocation(location, args);
	}
}

class ExecutableLocation {
	constructor(public readonly location: string, public readonly args: string[]) {
	}
}

class BitMagicDebugAdapterServerDescriptorFactory implements vscode.DebugAdapterDescriptorFactory {

	private server?: Net.Server;
	private readonly settingsLocalDebugging = Constants.SettingsLocalDebugger;
	private readonly settingsPortNumber = Constants.SettingsDebuggerDapPort;
	private readonly settingsUseLspProcessForDebugging = Constants.SettingsUseLspProcessForDebugging;
	private readonly settingsDisablePlatformCheck = Constants.SettingsDisablePlatformCheck;
	private readonly settingsAlternativeDebugger = Constants.SettingsAlternativeDebugger;
	private readonly settingsDebugger = Constants.SettingsDebuggerPath;
	private readonly settingsUseOwnDotnet = Constants.SettingsUseOwnDotnet;

	private readonly settingsEmulatorLocation = Constants.SettingsEmulatorLocation;
	private readonly settingsCustomEmulatorLocation = Constants.SettingsCustomEmulatorLocation;

	createDebugAdapterDescriptor(session: vscode.DebugSession, executable: vscode.DebugAdapterExecutable | undefined): vscode.ProviderResult<vscode.DebugAdapterDescriptor> {
		const config = vscode.workspace.getConfiguration();
		const disablePlatformCheck = config.get(this.settingsDisablePlatformCheck, false);
		const os = platform();

		if (!disablePlatformCheck) {
			if (os != 'win32' && os != 'linux') {
				bmOutput.appendLine(`Unsupported Platform '${os}', only windows and linux are currently supported.`);
				bmOutput.show();
				throw new Error(`Unsupported Platform '${os}', only windows and linux art currently supported.`);
			}
		}

		let localDebugging = config.get(this.settingsLocalDebugging, false);

		if (localDebugging) {
			var portNumber = config.get(this.settingsPortNumber, undefined);
			// make VS Code connect to debug server
			if (portNumber)
				return new vscode.DebugAdapterServer(portNumber);
		}

		// the official emulator is chosen on X16D's command line, so it needs its own process
		if (config.get(this.settingsUseLspProcessForDebugging, false) && !_startOfficialEmulator) {
			if (lspDapPort !== undefined) {
				bmOutput.appendLine(`Debugging via the shared language-server process (port ${lspDapPort}).`);
				return new vscode.DebugAdapterServer(lspDapPort);
			}
			bmOutput.appendLine('Shared debug process unavailable (starting up or recovering from a crash), starting a private debug session instead.');
		}

		if (executable)  // overridden somewhere?
			return executable;

		const exeExtension = os == 'win32' ? 'X16D.exe' : 'X16D';
		var debuggerTarget = config.get(this.settingsAlternativeDebugger, '');

		if (!debuggerTarget)
			debuggerTarget = config.get(this.settingsDebugger, '');

		if (!debuggerTarget.endsWith(path.sep))
			debuggerTarget += path.sep;

		if (debuggerTarget)
			return this.GetDebugAdaptor(debuggerTarget + exeExtension, config, _dni);

		debuggerTarget = config.get(this.settingsDebugger, '');

		if (debuggerTarget)
			return this.GetDebugAdaptor(debuggerTarget + exeExtension, config, _dni);

		bmOutput.appendLine('Cannot find debugger. Please check settings.');
		bmOutput.show();
		return undefined;
	}

	private GetDebugAdaptor(debuggerLocation: string, config: vscode.WorkspaceConfiguration, dni: DotNetInstaller): vscode.DebugAdapterExecutable {
		const _useOwnDotnet = config.get(this.settingsUseOwnDotnet, false);
		var emulatorLocation = config.get(this.settingsCustomEmulatorLocation, "");

		if (!emulatorLocation) {
			emulatorLocation = config.get(this.settingsEmulatorLocation, "");
		}

		let args: string[] = [];

		if (_useOwnDotnet) {
			args.push(debuggerLocation.replace('.exe', '') + '.dll');
		}

		if (emulatorLocation) {
			args.push(`--officialEmulator`);
			args.push(emulatorLocation)
		}

		if (_startOfficialEmulator) {
			args.push("--runInOfficialEmulator");
			_startOfficialEmulator = false;
		}

		const location = _useOwnDotnet ? dni.Location : debuggerLocation;
		var options = new DapOptions(path.dirname(location));

		bmOutput.appendLine(`Running: ${location} ${args.join(' ')}`);

		return new vscode.DebugAdapterExecutable(location, args, options);
	}

	dispose() {
		if (this.server) {
			this.server.close();
		}
	}
}

class DapOptions implements vscode.DebugAdapterExecutableOptions {
	constructor(cwd: string) {
		this.cwd = cwd;
	}
	cwd?: string;
}

export function deactivate() {
	bmOutput.appendLine("Deactivate");

	FrameControlView.deactivate();

	if (lspClient)
		lspClient.stop();
	deleteConnectionInfoFile();
}
