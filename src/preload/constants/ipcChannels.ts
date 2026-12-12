/**
 * IPC Channel Constants
 *
 * Centralized IPC channel names to avoid string duplication in preload bridge.
 */

// =============================================================================
// Config API Channels
// =============================================================================

/** Get application config */
export const CONFIG_GET = 'config:get';

/** Update config section */
export const CONFIG_UPDATE = 'config:update';

/** Add regex pattern to ignore list */
export const CONFIG_ADD_IGNORE_REGEX = 'config:addIgnoreRegex';

/** Remove regex pattern from ignore list */
export const CONFIG_REMOVE_IGNORE_REGEX = 'config:removeIgnoreRegex';

/** Add repository to ignore list */
export const CONFIG_ADD_IGNORE_REPOSITORY = 'config:addIgnoreRepository';

/** Remove repository from ignore list */
export const CONFIG_REMOVE_IGNORE_REPOSITORY = 'config:removeIgnoreRepository';

/** Snooze notifications */
export const CONFIG_SNOOZE = 'config:snooze';

/** Clear notification snooze */
export const CONFIG_CLEAR_SNOOZE = 'config:clearSnooze';

/** Add notification trigger */
export const CONFIG_ADD_TRIGGER = 'config:addTrigger';

/** Update notification trigger */
export const CONFIG_UPDATE_TRIGGER = 'config:updateTrigger';

/** Remove notification trigger */
export const CONFIG_REMOVE_TRIGGER = 'config:removeTrigger';

/** Get all triggers */
export const CONFIG_GET_TRIGGERS = 'config:getTriggers';

/** Test a trigger */
export const CONFIG_TEST_TRIGGER = 'config:testTrigger';

/** Select folders dialog */
export const CONFIG_SELECT_FOLDERS = 'config:selectFolders';

/** Select local Claude root folder */
export const CONFIG_SELECT_CLAUDE_ROOT_FOLDER = 'config:selectClaudeRootFolder';

/** Get effective/default Claude root folder info */
export const CONFIG_GET_CLAUDE_ROOT_INFO = 'config:getClaudeRootInfo';

/** Find WSL Claude root candidates (Windows only) */
export const CONFIG_FIND_WSL_CLAUDE_ROOTS = 'config:findWslClaudeRoots';

/** Open config file in external editor */
export const CONFIG_OPEN_IN_EDITOR = 'config:openInEditor';

/** Pin a session */
export const CONFIG_PIN_SESSION = 'config:pinSession';

/** Unpin a session */
export const CONFIG_UNPIN_SESSION = 'config:unpinSession';

/** Hide a session */
export const CONFIG_HIDE_SESSION = 'config:hideSession';

/** Unhide a session */
export const CONFIG_UNHIDE_SESSION = 'config:unhideSession';

/** Bulk hide sessions */
export const CONFIG_HIDE_SESSIONS = 'config:hideSessions';

/** Bulk unhide sessions */
export const CONFIG_UNHIDE_SESSIONS = 'config:unhideSessions';

// =============================================================================
// SSH API Channels
// =============================================================================

/** Connect to SSH host */
export const SSH_CONNECT = 'ssh:connect';

/** Disconnect SSH and switch to local */
export const SSH_DISCONNECT = 'ssh:disconnect';

/** Get current SSH connection state */
export const SSH_GET_STATE = 'ssh:getState';

/** Test SSH connection without switching */
export const SSH_TEST = 'ssh:test';

/** Get SSH config hosts from ~/.ssh/config */
export const SSH_GET_CONFIG_HOSTS = 'ssh:getConfigHosts';

/** Resolve a single SSH config host alias */
export const SSH_RESOLVE_HOST = 'ssh:resolveHost';

/** Save last SSH connection config */
export const SSH_SAVE_LAST_CONNECTION = 'ssh:saveLastConnection';

/** Get last saved SSH connection config */
export const SSH_GET_LAST_CONNECTION = 'ssh:getLastConnection';

/** SSH status event channel (main -> renderer) */
export const SSH_STATUS = 'ssh:status';

// =============================================================================
// Updater API Channels
// =============================================================================

/** Check for updates */
export const UPDATER_CHECK = 'updater:check';

/** Download available update */
export const UPDATER_DOWNLOAD = 'updater:download';

/** Quit and install downloaded update */
export const UPDATER_INSTALL = 'updater:install';

/** Status event channel (main -> renderer) */
export const UPDATER_STATUS = 'updater:status';

// =============================================================================
// Context API Channels
// =============================================================================

/** List all available contexts (local + SSH) */
export const CONTEXT_LIST = 'context:list';

/** Get active context ID */
export const CONTEXT_GET_ACTIVE = 'context:getActive';

/** Switch to a different context */
export const CONTEXT_SWITCH = 'context:switch';

/** Context changed event channel (main -> renderer) */
export const CONTEXT_CHANGED = 'context:changed';

// =============================================================================
// HTTP Server API Channels
// =============================================================================

/** Start HTTP sidecar server */
export const HTTP_SERVER_START = 'httpServer:start';

/** Stop HTTP sidecar server */
export const HTTP_SERVER_STOP = 'httpServer:stop';

/** Get HTTP server status */
export const HTTP_SERVER_GET_STATUS = 'httpServer:getStatus';

// =============================================================================
// Window Controls API (Windows / Linux — native title bar is hidden)
// =============================================================================

/** Minimize window */
export const WINDOW_MINIMIZE = 'window:minimize';

/** Maximize or restore window */
export const WINDOW_MAXIMIZE = 'window:maximize';

/** Close window */
export const WINDOW_CLOSE = 'window:close';

/** Whether the window is currently maximized */
export const WINDOW_IS_MAXIMIZED = 'window:isMaximized';

/** Relaunch the application */
export const APP_RELAUNCH = 'app:relaunch';

/** Refresh session shortcut (main → renderer, triggered by Ctrl+R / Cmd+R) */
export const SESSION_REFRESH = 'session:refresh';

// =============================================================================
// Search API Channels
// =============================================================================

/** Find a session by its exact UUID across all projects */
export const FIND_SESSION_BY_ID = 'find-session-by-id';

// =============================================================================
// Memory API Channels
// =============================================================================

/** Check whether a project has a memory directory with any .md files */
export const MEMORY_HAS_MEMORY = 'memory:hasMemory';

/** Read parsed MEMORY.md index + orphan files for a project */
export const MEMORY_GET_INDEX = 'memory:getIndex';

/** Read a single memory .md file */
export const MEMORY_READ_FILE = 'memory:readFile';

/** List available external apps for the Open-In menu */
export const MEMORY_LIST_OPENERS = 'memory:listAvailableOpeners';

/** Open a memory file or directory in an external app */
export const MEMORY_OPEN_IN = 'memory:openIn';

/** Copy a memory file or directory path to the clipboard */
export const MEMORY_COPY_PATH = 'memory:copyPath';

/** Memory file change event (main → renderer) */
export const MEMORY_CHANGED = 'memory:changed';

// =============================================================================
// File viewer: files Claude mentions, shown in the right pane
// =============================================================================

/** Which of these paths can be shown */
export const FILE_CHECK_VIEWABLE = 'file:check-viewable';

/** Read a viewable file as text */
export const FILE_READ_TEXT = 'file:read-text';

/** Start watching an open file */
export const FILE_WATCH = 'file:watch';

/** Stop watching an open file */
export const FILE_UNWATCH = 'file:unwatch';

/** A watched file changed (main → renderer) */
export const FILE_CHANGED = 'file:changed';

/** Find sessions whose IDs contain a given hex fragment */
export const FIND_SESSIONS_BY_PARTIAL_ID = 'find-sessions-by-partial-id';

// =============================================================================
// Agent (POC): send prompts to a session via the Claude Agent SDK
// =============================================================================

/** Send a prompt to a session (resumes it on first use) */
export const AGENT_SEND_PROMPT = 'agent:sendPrompt';

/** Interrupt the running turn */
export const AGENT_INTERRUPT = 'agent:interrupt';

/** Answer a pending permission request */
export const AGENT_RESPOND_PERMISSION = 'agent:respondPermission';

/** Get current status + pending permission requests for a session */
export const AGENT_GET_STATE = 'agent:getState';

/** Slash commands for a session's `/` menu */
export const AGENT_GET_COMMANDS = 'agent:getCommands';

/** Files and folders for a session's `@` menu */
export const AGENT_SEARCH_FILES = 'agent:searchFiles';

/** Start a shell in the right-hand terminal panel */
export const TERMINAL_CREATE = 'terminal:create';

/** Keystrokes for a terminal */
export const TERMINAL_WRITE = 'terminal:write';

/** Resize a terminal */
export const TERMINAL_RESIZE = 'terminal:resize';

/** Kill a terminal's shell */
export const TERMINAL_KILL = 'terminal:kill';

/** Terminal output (main -> renderer) */
export const TERMINAL_DATA = 'terminal:data';

/** Terminal shell exited (main -> renderer) */
export const TERMINAL_EXIT = 'terminal:exit';

/** Resume the session in the user's terminal */
export const AGENT_OPEN_IN_TERMINAL = 'agent:openInTerminal';

/** Change a session's permission mode */
export const AGENT_SET_PERMISSION_MODE = 'agent:setPermissionMode';

/** Models for the model picker */
export const AGENT_GET_MODELS = 'agent:getModels';

/** Switch a session's model */
export const AGENT_SET_MODEL = 'agent:setModel';

/** MCP server status of a session's process */
export const AGENT_GET_MCP_SERVERS = 'agent:getMcpServers';

/** Enable or disable an MCP server */
export const AGENT_TOGGLE_MCP_SERVER = 'agent:toggleMcpServer';

/** Reconnect an MCP server */
export const AGENT_RECONNECT_MCP_SERVER = 'agent:reconnectMcpServer';

/** Stop a session's CLI process */
export const AGENT_CLOSE_SESSION = 'agent:closeSession';

/** Show a native notification for a session */
export const AGENT_NOTIFY = 'agent:notify';

/** Notification clicked: focus this session's tab (main → renderer) */
export const AGENT_FOCUS_SESSION = 'agent:focusSession';

/** Status change event (main → renderer) */
export const AGENT_STATUS = 'agent:status';

/** Permission request event (main → renderer) */
export const AGENT_PERMISSION = 'agent:permission';

/** Permission request resolved/cancelled event (main → renderer) */
export const AGENT_PERMISSION_RESOLVED = 'agent:permissionResolved';

/** Element tree of a plugin pane (e.g. /git) */
export const AGENT_RENDER_PLUGIN_PANE = 'agent:renderPluginPane';

/** Click, typing or pick on a plugin pane element */
export const AGENT_PLUGIN_ACTION = 'agent:pluginAction';

/** Switch the shown plugin pane */
export const AGENT_SHOW_PLUGIN_PANE = 'agent:showPluginPane';

/** Close a plugin pane */
export const AGENT_CLOSE_PLUGIN_PANE = 'agent:closePluginPane';

/** Event: a session's plugin pane roster changed */
export const AGENT_PLUGIN_PANES = 'agent:pluginPanes';

/** Event: a plugin redrew; refetch pane trees */
export const AGENT_PLUGIN_INVALIDATE = 'agent:pluginInvalidate';

// =============================================================================
// Link Profile API Channels (Chrome profile per repository)
// =============================================================================

/** Get Chrome profiles and saved per-repo choices */
export const LINKS_GET_STATE = 'links:get-state';

/** Open a URL in the system default or a Chrome profile */
export const LINKS_OPEN = 'links:open';

/** Save or clear a repository's link choice */
export const LINKS_SET_REPO_CHOICE = 'links:set-repo-choice';

/** Remember the most recently picked Chrome profile */
export const LINKS_SET_LAST_PROFILE = 'links:set-last-profile';

/** Event: main caught a new-window link and hands it to the renderer's opener */
export const LINKS_OPEN_REQUEST = 'links:open-request';

// =============================================================================
// Themes API Channels (custom theme files)
// =============================================================================

/** List built-in and custom themes */
export const THEMES_LIST = 'themes:list';

/** Get one theme file */
export const THEMES_GET = 'themes:get';

/** Save a custom theme */
export const THEMES_SAVE = 'themes:save';

/** Delete a custom theme */
export const THEMES_DELETE = 'themes:delete';

/** Rename a custom theme (display name only) */
export const THEMES_RENAME = 'themes:rename';

/** Duplicate a theme, following the palette or exactly */
export const THEMES_DUPLICATE = 'themes:duplicate';

/** Import theme text (native or VS Code) */
export const THEMES_IMPORT_TEXT = 'themes:import-text';

/** Import a theme file picked in an open dialog */
export const THEMES_IMPORT_FILE = 'themes:import-file';

/** Export a theme to a file picked in a save dialog */
export const THEMES_EXPORT_FILE = 'themes:export-file';

/** Show a theme file in Finder or Explorer */
export const THEMES_REVEAL = 'themes:reveal';

/** Event: the themes folder changed */
export const THEMES_CHANGED = 'themes:changed';
