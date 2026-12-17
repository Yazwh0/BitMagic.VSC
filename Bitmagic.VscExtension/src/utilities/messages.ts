export class messages
{
    public static search = "search";
    public static resetSearch = "resetSearch";
    public static updateRows = "updateRows";
    public static updateMemoryDisplay = "memoryUpdate";
    public static displaySearchResults = "memoryValueLocations";
    public static updateHistory = "history";
    public static showFile = "showFile";
    public static fetchAllComplete = "fetchAllComplete";

    public static debuggerSearch = "getMemoryValueLocations";   // DEBUGGER
    public static getMemoryUse = "getMemoryUse";                // DEBUGGER
    public static getHistory = "getHistory";                    // DEBUGGER
    public static getAllHistory = "getAllHistory";                    // DEBUGGER
    public static getMoreHistory = "getMoreHistory";                    // DEBUGGER
    public static resetHistory = "resetHistory";                    // DEBUGGER

    public static spriteView = "spriteView";
    public static getSprites = "getSprites";                    // DEBUGGER
    public static setSpriteHighlight = "setDebugColours";
    public static resetSpriteHighlight = "resetDebugColours";

    public static getCpuProfile = "getCpuProfile";
    public static getCpuProfileImage = "getCpuProfileImage";
    public static updateCpuProfileImage = "updateCpuProfileImage";
    public static updateCpuProfiler = "updateCpuProfiler";

    public static readMemory = "readMemory";                    // DEBUGGER (standard DAP)
    public static writeMemory = "writeMemory";                  // DEBUGGER (standard DAP)
    public static readMemoryPage = "readMemoryPage";
    public static memoryPageUpdate = "memoryPageUpdate";
    public static writeMemoryByte = "writeMemoryByte";

    public static searchMemory = "searchMemory";                 // DEBUGGER (custom)
    public static openSearch = "openSearch";
    public static searchResults = "searchResults";

    public static keyboardInput = "keyboardInput";               // DEBUGGER (custom)
    public static mouseInput = "mouseInput";                     // DEBUGGER (custom)
    public static exceptionInfo = "exceptionInfo";                // DEBUGGER (standard DAP)

    public static getScreen = "getScreen";                       // DEBUGGER (custom)
    public static frameControlReady = "frameControlReady";
    public static frameControlState = "frameControlState";
    public static updateFrame = "updateFrame";
    public static frameUpdate = "frameUpdate";
    public static frameUpdateFailed = "frameUpdateFailed";
    public static framePause = "framePause";
    public static frameStep = "frameStep";
    public static frameRun = "frameRun";
    public static beamTarget = "beamTarget";
    public static beamTargetEnd = "beamTargetEnd";
    public static beamTargetState = "beamTargetState";
    public static frameRenderMode = "frameRenderMode";
    public static beamScrub = "beamScrub";                       // DEBUGGER (custom)
    public static setMute = "setMute";                           // DEBUGGER (custom)
    public static frameMute = "frameMute";

    public static takeSnapshot = "takeSnapshot";                 // DEBUGGER (custom)
    public static getSnapshots = "getSnapshots";                 // DEBUGGER (custom)
    public static restoreSnapshot = "restoreSnapshot";           // DEBUGGER (custom)
    public static deleteSnapshot = "deleteSnapshot";             // DEBUGGER (custom)
    public static renameSnapshot = "renameSnapshot";             // DEBUGGER (custom)
    public static saveSnapshot = "saveSnapshot";                 // DEBUGGER (custom)
    public static loadSnapshot = "loadSnapshot";                 // DEBUGGER (custom)
    public static snapshotTake = "snapshotTake";
    public static snapshotRestore = "snapshotRestore";
    public static snapshotRename = "snapshotRename";
    public static snapshotDelete = "snapshotDelete";
    public static snapshotSave = "snapshotSave";
    public static snapshotLoad = "snapshotLoad";
    public static snapshotList = "snapshotList";

    public static startAudioRecording = "startAudioRecording";   // DEBUGGER (custom)
    public static stopAudioRecording = "stopAudioRecording";     // DEBUGGER (custom)

    public static startVideoRecording = "startVideoRecording";   // DEBUGGER (custom)
    public static stopVideoRecording = "stopVideoRecording";     // DEBUGGER (custom)
}
