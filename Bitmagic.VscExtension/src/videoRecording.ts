import * as vscode from 'vscode';
import * as path from 'path';
import { messages } from './utilities/messages';

// Video recording to MP4 (X16D's RecordingManager): start and stop commands, a status bar item while a BitMagic session
// is running, and a message once the file is written. X16D sends bm_videoRecording when a recording starts or stops,
// whatever started it (these commands, .capturevideo, the launch config or an agent), and again when the MP4 is done.

const debugType = 'bmasm';

interface VideoRecordingEventBody {
    recording: boolean;
    path: string;
    finished?: boolean;
    error?: string;
    seconds?: number;
}

export function registerVideoRecording(context: vscode.ExtensionContext) {
    const status = vscode.window.createStatusBarItem('bitmagic.videoRecording', vscode.StatusBarAlignment.Left, 50);
    status.name = 'BitMagic Video Recording';
    context.subscriptions.push(status);

    // recording per session, by id
    const recording = new Map<string, string>();

    const update = () => {
        const session = vscode.debug.activeDebugSession;
        if (!session || session.type !== debugType) {
            status.hide();
            return;
        }

        const current = recording.get(session.id);
        if (current) {
            status.text = '$(record) REC';
            status.tooltip = `Recording video to ${current}\nClick to stop.`;
            status.command = 'bitmagic.stopVideoRecording';
            status.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
        } else {
            status.text = '$(device-camera-video)';
            status.tooltip = 'Record the X16 display and audio to an MP4';
            status.command = 'bitmagic.startVideoRecording';
            status.backgroundColor = undefined;
        }
        status.show();
    };

    const activeSession = (): vscode.DebugSession | undefined => {
        const session = vscode.debug.activeDebugSession;
        if (!session || session.type !== debugType) {
            vscode.window.showErrorMessage('Video recording needs a running BitMagic debug session.');
            return undefined;
        }
        return session;
    };

    context.subscriptions.push(
        vscode.commands.registerCommand('bitmagic.startVideoRecording', async () => {
            const session = activeSession();
            if (!session) return;

            try {
                const reply = await session.customRequest(messages.startVideoRecording, {});
                if (!reply?.Success)
                    vscode.window.showErrorMessage(`Couldn't start recording: ${reply?.Error ?? 'no reply'}`);
            } catch (err) {
                vscode.window.showErrorMessage(`Couldn't start recording: ${err}`);
            }
        }),

        vscode.commands.registerCommand('bitmagic.stopVideoRecording', async () => {
            const session = activeSession();
            if (!session) return;

            try {
                // the MP4 is finished in the background, bm_videoRecording says when
                const reply = await session.customRequest(messages.stopVideoRecording, { Wait: false });
                if (!reply?.Success)
                    vscode.window.showErrorMessage(`Couldn't stop recording: ${reply?.Error ?? 'no reply'}`);
            } catch (err) {
                vscode.window.showErrorMessage(`Couldn't stop recording: ${err}`);
            }
        }),

        vscode.debug.onDidReceiveDebugSessionCustomEvent(e => {
            if (e.session.type !== debugType || e.event !== 'bm_videoRecording')
                return;

            const body = e.body as VideoRecordingEventBody;

            if (body.recording)
                recording.set(e.session.id, body.path);
            else if (recording.get(e.session.id) === body.path)
                recording.delete(e.session.id);

            update();

            if (body.finished)
                showFinished(body);
        }),

        vscode.debug.onDidChangeActiveDebugSession(() => update()),
        vscode.debug.onDidStartDebugSession(() => update()),
        vscode.debug.onDidTerminateDebugSession(session => {
            recording.delete(session.id);
            update();
        })
    );

    update();
}

async function showFinished(body: VideoRecordingEventBody) {
    if (body.error) {
        vscode.window.showErrorMessage(`Video recording failed: ${body.error}`);
        return;
    }

    const length = body.seconds === undefined ? '' : `, ${body.seconds.toFixed(1)}s`;
    const choice = await vscode.window.showInformationMessage(`Saved video ${path.basename(body.path)}${length}.`, 'Open', 'Show in Folder');
    const uri = vscode.Uri.file(body.path);

    if (choice === 'Open')
        vscode.env.openExternal(uri);
    else if (choice === 'Show in Folder')
        vscode.commands.executeCommand('revealFileInOS', uri);
}
