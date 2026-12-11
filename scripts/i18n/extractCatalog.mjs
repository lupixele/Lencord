#!/usr/bin/env node
/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "fs";
import path from "path";
import ts from "typescript";

const ROOT = path.resolve(import.meta.dirname, "../..");
const SRC = path.join(ROOT, "src");
const PLUGINS_DIR = path.join(SRC, "plugins");
const OUTPUT_PATH = path.join(SRC, "i18n", "catalog.en.json");

const PLUGIN_TAGS = [
    "Accessibility",
    "Activity",
    "Appearance",
    "Chat",
    "Commands",
    "Console",
    "Customisation",
    "Developers",
    "Emotes",
    "Friends",
    "Fun",
    "Media",
    "Notifications",
    "Organisation",
    "Privacy",
    "Reactions",
    "Roles",
    "Servers",
    "Shortcuts",
    "Utility",
    "Voice",
];

// Core Lencord UI & settings strings not automatically extracted from plugin definitions
const CORE_UI_STRINGS = [
    // Sidebar / Settings section
    "Lencord Settings",
    "Lencord",
    "Plugins",
    "Themes",
    "Updater",
    "Lencord Updater",
    "Cloud",
    "Lencord Cloud",
    "Backup & Restore",
    "Patch Helper",
    "Lencord Buttons",

    // Language settings
    "Language",
    "Choose the language used for Lencord settings, tabs, and plugins.",
    "Same as Discord ({language})",
    "Same as Discord",
    "Follows Discord's active language setting.",

    // Main Lencord Settings tab
    "Donations",
    "Thank you for donating!",
    "You can manage your perks at any time by messaging @vending.machine.",
    "Lencord (Vencord Fork)",
    "Lencord is built on Vencord. Please consider supporting the development of upstream Vencord by donating!",
    "Contributions",
    "Thank you for contributing!",
    "Since you've contributed to Vencord you now have a cool new badge!",
    "See what you've contributed to",
    "Quick Actions",
    "Notification Log",
    "Edit QuickCSS",
    "Relaunch Discord",
    "Open Settings Folder",
    "View Source Code",
    "Open Component Playground",
    "Settings",
    "Hint: You can change the position of this settings section in the",
    "settings of the Settings plugin",
    "Enable Custom CSS",
    "Apply your configured QuickCSS",
    "Block Discord Analytics",
    "Disable Background Optimization",
    "Keeps the app window updating even when it is not fully focused. Solves Discord unloading / disconnecting",
    "Enable the system's title bar in addition to Discord's custom one",
    "Enable window transparency",
    "A theme that supports transparency is required or this will do nothing. Stops the window from being resizable as a side effect",
    "Disable minimum window size",
    "Allows you to resize the window to any size, even smaller than Discord's minimum size",
    "Register Ctrl+Q as shortcut to close Discord (Alternative to Alt+F4)",
    "Enable React Developer Tools",
    "Mainly useful for plugin developers. Ignore this if you don't know what it is",

    // Windows Material / MacOS Vibrancy
    "Background Material",
    "Windows transparent background effects. You need a theme that supports transparency or this will do nothing. A restart is required after changing this setting.",
    "None",
    "Mica (incorporates system theme + desktop wallpaper to paint the background)",
    "Tabbed (variant of Mica with stronger background tinting)",
    "Acrylic (blurs the window behind Vesktop for a translucent background)",
    "MacOS Window vibrancy style (requires restart)",
    "Window vibrancy style",
    "No vibrancy",
    "Under Page (window tinting)",
    "Content",
    "Window",
    "Selection",
    "Titlebar",
    "Header",
    "Sidebar",
    "Tooltip",
    "Menu",
    "Popover",
    "Fullscreen UI (transparent but slightly muted)",
    "HUD (Most transparent)",

    // Notification Settings & Log
    "Notifications",
    "Settings for Notifications sent by Lencord. This does NOT include Discord notifications (messages, etc)",
    "Notification Settings",
    "View Notification Log",
    "Notification Style",
    "Desktop Notification Permission denied",
    "You have denied Notification Permissions. Thus, Desktop notifications will not work!",
    "Some plugins may show you notifications. These come in two styles:",
    "Lencord Notifications",
    "These are in-app notifications",
    "Desktop Notifications",
    "Native Desktop notifications (like when you get a ping)",
    "Only use Desktop notifications when Discord is not focused",
    "Always use Desktop notifications",
    "Always use Lencord notifications",
    "Notification Position",
    "Bottom Right",
    "Top Right",
    "Notification Timeout",
    "Set to 0s to never automatically time out",
    "Notification Log Limit",
    "The amount of notifications to save in the log until old ones are removed.",
    "Set to 0 to disable Notification log and ∞ to never automatically remove old Notifications",
    "No notifications yet",
    "Clear Notification Log",
    "Are you sure?",
    "This will permanently remove {count} notifications. This action cannot be undone.",
    "This will permanently remove 1 notification. This action cannot be undone.",
    "Do it!",

    // Plugins tab & Plugin Modal
    "Restart required!",
    "Restart now to apply new plugins and their settings",
    "Restart",
    "Plugin Management",
    "Press the cog wheel or info icon to get more info on a plugin",
    "Plugins with a cog wheel have settings you can modify!",
    "The following plugins require a restart:",
    "Are you looking for:",
    "Only available on the Discord Desktop app or Vesktop",
    "Only available on the Discord Desktop app",
    "Only available on the Vesktop app",
    "Only available on the Vesktop app and the Web version of Discord",
    "Only available on the Developer version of Lencord",
    "Only available on the Web Browser version of Lencord",
    "No plugins meet the search criteria.",
    "Filters",
    "Search for a plugin...",
    "Show All",
    "Show Favorites",
    "Show Enabled",
    "Show Disabled",
    "Show New",
    "Show UserPlugins",
    "Show API Plugins",
    "Filter by Type",
    "Filter by Tags",
    "Required Plugins",
    "This plugin is required for Lencord to function.",
    "This plugin is required by:",
    "NEW",
    "There are no settings for this plugin.",
    "Authors",
    "Loading...",
    "View more info",
    "View source code",
    "Unfavorite plugin",
    "Favorite plugin - pins it to the top of the plugin list",
    "An error occurred while rendering this plugin's custom Info Component",
    "Select an option",
    "Enter a number",
    "Enter a value",
    "Invalid input provided",
    "Value must be between {min} and {max}",
    "Value must be at least {min}",
    "Value must be at most {max}",
    "Failed to start dependencies: {list}",
    "Error while starting plugin {name}",
    "Error while stopping plugin {name}",

    // UI Elements modal
    "Manage plugin UI elements",
    "Allows you to hide buttons you don't like",
    "Chatbar Buttons",
    "These are the buttons on the right side of the chat input bar",
    "Message Popover Buttons",
    "These are the floating buttons on the right when you hover over a message",
    "Buttons of enabled plugins will appear here.",

    // Contributor Modal
    "contributed",
    "This person has contributed to {count} plugins!",
    "This person has contributed to 1 plugin!",
    "This person has not made any plugins. They likely contributed to Lencord in other ways!",

    // Themes tab
    "Local Themes",
    "Online Themes",
    "Themes are disabled",
    "Local and Online themes are currently toggled off. Your enabled theme selections are preserved.",
    "Re-enable Themes",
    "Theme Performance",
    "Themes and custom CSS have the potential to cause major lag! If you experience performance issues, try disabling your themes and CSS to see if they're the cause. The most common cause of lag is the :has() operator.",
    "Find Themes:",
    "BetterDiscord theme list",
    "GitHub",
    "If using the BD site, click on \"Download\" and place the downloaded .theme.css file into your themes folder.",
    "External Resources",
    "For security reasons, loading resources (styles, fonts, images, ...) from most sites is blocked.",
    "Make sure all your assets are hosted on GitHub, GitLab, Codeberg, Imgur, Discord or Google Fonts.",
    "Upload Theme",
    "Open Themes Folder",
    "Load missing Themes",
    "Edit ClientTheme",
    "This section is for advanced users. If you are having difficulties using it, use the Local Themes tab instead.",
    "Paste links to css files here",
    "One link per line",
    "You can prefix lines with @light or @dark to toggle them based on your Discord theme",
    "Make sure to use direct links to files (raw or github.io)!",
    "Enter Theme Links...",
    "Themes are not supported on the Userscript!",
    "You can instead install themes with the Stylus extension!",
    "Website",
    "Discord Server",
    "Invalid or expired invite",
    "Blocked Resources",
    "Some images, styles, or fonts were blocked because they come from disallowed domains.",
    "It is highly recommended to move them to GitHub or Imgur. But you may also allow domains if you fully trust them.",
    "After allowing a domain, you have to fully close (from tray / task manager) and restart Discord to apply the change.",
    "After allowing a domain, you have to fully close (from tray / task manager) and restart Vesktop to apply the change.",
    "Blocked URLs",
    "Allow",
    "Imgur links should be direct links in the form of https://i.imgur.com/...",
    "To obtain a direct link, right-click the image and select \"Copy image address\".",

    // Updater tab & Prompts
    "Automatically update",
    "Automatically update Lencord without confirmation prompt",
    "Get notified when an automatic update completes",
    "Show a notification when Lencord automatically updates",
    "Repo",
    "Failed to retrieve - check console",
    "Updates",
    "Your local copy has more recent commits. Please stash or reset them.",
    "Failed to check updates. Check the console for more info",
    "An unknown error occurred",
    "There is 1 Update",
    "There are {count} Updates",
    "Up to Date!",
    "Update Success!",
    "Successfully updated. Restart now to apply the changes?",
    "Not now!",
    "Update Now",
    "Check for Updates",
    "No updates found!",
    "Restart Required",
    "A restart is required to apply this change",
    "Restart now",
    "Later!",
    "Lencord has been updated!",
    "Click here to restart",
    "A Lencord update is available!",
    "Click here to view the update",

    // Cloud & Backup/Restore tabs
    "Cloud Integrations",
    "We've noticed you have cloud integrations enabled in another client! Due to limitations, you will need to re-authenticate to continue using them. Click here to go to the settings page to do so!",
    "Cloud Settings",
    "Your settings have been updated! Click here to restart to fully apply changes!",
    "Enable Cloud Integrations",
    "This will request authorization if you have not yet set up cloud integrations.",
    "Backend URL",
    "Which backend to use when using cloud integrations.",
    "Invalid URL",
    "Reauthorise",
    "Settings Sync",
    "Enable Settings Sync",
    "Save your Lencord settings to the cloud so you can easily keep them the same on all your devices",
    "Sync Rules for This Device",
    "This setting controls how settings move between this device and the cloud. You can let changes flow both ways, or choose one place to be the main source of truth.",
    "Two-way sync (changes go both directions)",
    "This device is the source (upload only)",
    "The cloud is the source (download only)",
    "Do not sync automatically (manual sync via buttons below only)",
    "Upload Settings",
    "Download Settings",
    "This will replace your current settings with the ones saved in the cloud. Be careful!",
    "Reset Cloud Data",
    "Delete Settings from Cloud",
    "Delete your Cloud Account",
    "Once your data is erased, we cannot recover it. There's no going back!",
    "Erase it!",
    "Nevermind",
    "Warning",
    "Importing a settings file will overwrite your current settings.",
    "You can import and export your Lencord settings as a JSON file. This allows you to easily transfer your settings to another device, or recover your settings after reinstalling Lencord or Discord.",
    "Settings Export contains:",
    "Custom QuickCSS",
    "Theme Links",
    "Plugin Settings",
    "Import Settings",
    "Export Settings",

    // Toolbox & Keybinds
    "Open Notification Log",
    "Enable Themes",
    "Disable Themes",
    "Enable QuickCSS",
    "Edit QuickCSS",
    "Manage Themes",
    "Open Settings",
    "Restart to apply the change",
    "Lencord Toolbox",
    "Keybinds",
    "Click a shortcut pill and press a key combination. Press Esc to cancel, or Backspace/Delete to clear.",
    "Press a key combination (Esc to cancel)",
    "Click to set keybind",
    "Press keys...",
    "Clear keybind",
    "Reset to default",
    "Unbound",
    "Themes enabled",
    "Themes disabled",
    "QuickCSS enabled",
    "QuickCSS disabled",
    "Toggle Themes",
    "Toggle Local Themes, Online Themes, and/or QuickCSS on or off.",
    "Toggle QuickCSS",
    "Toggle custom QuickCSS independently from themes.",
    "Open the Lencord QuickCSS editor.",
    "Open Themes Settings",
    "Open the Lencord Themes settings modal.",
    "Open Plugins Settings",
    "Open the Lencord Plugins settings modal.",
    "Reload / Relaunch Discord",
    "Relaunch the desktop app or reload the page.",

    // Support Helper
    "Hold on!",
    "Understood",
    "OK",
    "Outdated Vesktop",
    "Update now",
    "Don't show this again",
    "Send Lencord debug info",
    "Send Lencord plugin list",

    // Custom ported plugins runtime UI / context menus / toasts / commands
    "Select for Bulk Delete",
    "Remove from Bulk Delete",
    "Bulk Select Deletable Below",
    "Bulk Select Deletable Above",
    "Review & Delete ({count})",
    "Clear Selection",
    "Bulk Delete ({count} selected)",
    "No additional deletable messages found in that direction",
    "Bulk Delete: Messages selected across chats.",
    "Click to remove from bulk delete selection",
    "Toggle bulk delete selection",
    "Selected",
    "Delete Selected",
    "Cancel",
    "Compress & Upload Image",
    "Copy Bio",
    "Copy Pronouns",
    "This user has no bio.",
    "Copied user bio!",
    "Copied user pronouns!",
    "Direct Message",
    "Group DM",
    "Unknown User",
    "Sent an embed",
    "Sent a message",
    "Expand Message Bar",
    "Collapse Message Bar",
    "Delete Channel (Instant)",
    "Hold Shift while clicking Delete Channel (Instant) to confirm",
    "Deleted #{channel}",
    "Failed to delete #{channel}",
    "Fix {site} links",
    "{site} mirror service",
    "Lurk in Server",
    "Enter a guild ID or invite link/code to preview without joining.",
    "Previewing {guild} (Lurk mode)",
    "Leave Group Silently",
    "Edit Message Locally",
    "Changes are visible only on this client and are not sent to Discord.",
    "Reset Original",
    "Save Locally",
    "Cleared local edit (reload channel to restore server text)",
    "Stop Watching Activity",
    "Watch Activity",
    "Activity Log",
    "Jump",
    "Quick Voice & Chime Controls",
    "Configure your goodbye Soundboard sound, preferred output device, and Discord voice join/leave chimes.",
    "Join Chime: Muted",
    "Join Chime: Enabled",
    "Leave Chime: Muted",
    "Leave Chime: Enabled",
    "Leave VC Now (With Goodbye Sound)",
    "Preferred Output Device on Join",
    "Keep current Discord output device",
    "Goodbye Soundboard Sound",
    "None (disconnect normally)",
    "Leave with Goodbye Sound",
    "You are not connected to a voice channel.",
    "Could not play goodbye sound; leaving anyway.",
    "Failed to send goodbye sound; disconnecting anyway.",
    "Send a long message automatically split into parts",
    "Open Long Message Composer",
    "Send Long Message",
    "HypeSquad House",
    "Joined {house}!",
    "Left HypeSquad.",
    "Owner",
    "Admin",
    "Manager",
    "Mod",
];

function walk(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
    }
    return out;
}

function wordsFromCamel(text) {
    return text.split(/(?=[A-Z][a-z])|(?<=[a-z])(?=[A-Z])/).filter(Boolean).map(w => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase()));
}

function wordsToTitle(words) {
    return words.map(w => (w ? w[0].toUpperCase() + w.slice(1) : "")).join(" ");
}

function getPropName(node) {
    if (!node) return null;
    if (ts.isIdentifier(node)) return node.text;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    return null;
}

function getStringValue(node) {
    if (!node) return null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        return node.text;
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
        const l = getStringValue(node.left);
        const r = getStringValue(node.right);
        if (l !== null && r !== null) return l + r;
    }
    return null;
}

const strings = new Set(CORE_UI_STRINGS);
const pluginTitles = new Map();
const tags = new Set(PLUGIN_TAGS);

function addString(s) {
    if (typeof s !== "string") return;
    const trimmed = s.trim();
    if (!trimmed) return;
    strings.add(s);
}

for (const file of walk(SRC)) {
    const code = fs.readFileSync(file, "utf8");
    const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
    const inPlugins = file.startsWith(PLUGINS_DIR);

    function visit(node) {
        if (ts.isCallExpression(node)) {
            if (ts.isIdentifier(node.expression)) {
                const fn = node.expression.text;
                if (inPlugins && fn === "definePlugin" && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0])) {
                    for (const prop of node.arguments[0].properties) {
                        if (!ts.isPropertyAssignment(prop)) continue;
                        const key = getPropName(prop.name);
                        if (key === "name") {
                            const name = getStringValue(prop.initializer);
                            if (name) {
                                pluginTitles.set(name, wordsToTitle(wordsFromCamel(name)));
                            }
                        } else if (key === "description") {
                            addString(getStringValue(prop.initializer));
                        } else if (key === "tags" && ts.isArrayLiteralExpression(prop.initializer)) {
                            for (const el of prop.initializer.elements) {
                                const tag = getStringValue(el);
                                if (tag) tags.add(tag);
                            }
                        } else if (key === "commands" && ts.isArrayLiteralExpression(prop.initializer)) {
                            for (const cmdObj of prop.initializer.elements) {
                                if (!ts.isObjectLiteralExpression(cmdObj)) continue;
                                extractCommandStrings(cmdObj);
                            }
                        } else if (key === "chatBarButton" && ts.isObjectLiteralExpression(prop.initializer)) {
                            // Handled via JSX below
                        }
                    }
                } else if (inPlugins && fn === "definePluginSettings" && node.arguments[0] && ts.isObjectLiteralExpression(node.arguments[0])) {
                    for (const sp of node.arguments[0].properties) {
                        if (!ts.isPropertyAssignment(sp) || !ts.isObjectLiteralExpression(sp.initializer)) continue;
                        const settingKey = getPropName(sp.name);
                        let isCustom = false;
                        let hasDisplayName = false;
                        for (const p of sp.initializer.properties) {
                            if (!ts.isPropertyAssignment(p)) continue;
                            const pname = getPropName(p.name);
                            if (pname === "type" && p.initializer.getText(sf).includes("CUSTOM")) {
                                isCustom = true;
                            } else if (pname === "displayName") {
                                hasDisplayName = true;
                                addString(getStringValue(p.initializer));
                            } else if (pname === "description" || pname === "placeholder") {
                                addString(getStringValue(p.initializer));
                            } else if (pname === "options" && ts.isArrayLiteralExpression(p.initializer)) {
                                for (const el of p.initializer.elements) {
                                    if (!ts.isObjectLiteralExpression(el)) continue;
                                    for (const op of el.properties) {
                                        if (ts.isPropertyAssignment(op) && getPropName(op.name) === "label") {
                                            addString(getStringValue(op.initializer));
                                        }
                                    }
                                }
                            }
                        }
                        if (settingKey && !isCustom && !hasDisplayName) {
                            addString(wordsToTitle(wordsFromCamel(settingKey)));
                        }
                    }
                } else if ((fn === "t" || fn === "translate") && node.arguments[0]) {
                    addString(getStringValue(node.arguments[0]));
                }
            }
        }

        if (inPlugins && (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node))) {
            const tagName = node.tagName.getText(sf);
            if (tagName === "ChatBarButton") {
                for (const attr of node.attributes.properties) {
                    if (ts.isJsxAttribute(attr) && attr.name.text === "tooltip" && attr.initializer && ts.isStringLiteral(attr.initializer)) {
                        addString(attr.initializer.text);
                    }
                }
            }
        }

        if (inPlugins && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "addMessagePopoverButton") {
            // Walk returned object literal properties named label
            visitPopover(node);
        }

        ts.forEachChild(node, visit);
    }

    function extractCommandStrings(obj) {
        for (const p of obj.properties) {
            if (!ts.isPropertyAssignment(p)) continue;
            const k = getPropName(p.name);
            if (k === "description") {
                addString(getStringValue(p.initializer));
            } else if (k === "options" && ts.isArrayLiteralExpression(p.initializer)) {
                for (const optEl of p.initializer.elements) {
                    if (ts.isObjectLiteralExpression(optEl)) {
                        extractCommandStrings(optEl);
                    }
                }
            } else if (k === "choices" && ts.isArrayLiteralExpression(p.initializer)) {
                for (const chEl of p.initializer.elements) {
                    if (ts.isObjectLiteralExpression(chEl)) {
                        for (const cp of chEl.properties) {
                            if (ts.isPropertyAssignment(cp) && (getPropName(cp.name) === "name" || getPropName(cp.name) === "label")) {
                                addString(getStringValue(cp.initializer));
                            }
                        }
                    }
                }
            }
        }
    }

    function visitPopover(rootNode) {
        function inner(n) {
            if (ts.isPropertyAssignment(n) && getPropName(n.name) === "label") {
                addString(getStringValue(n.initializer));
            }
            ts.forEachChild(n, inner);
        }
        inner(rootNode);
    }

    visit(sf);
}

// Add dynamic FixLinkPreviews site strings cleanly
const fixLinkSites = [
    "X (Twitter)", "Instagram", "TikTok", "Reddit", "Bluesky", "Threads",
    "Tumblr", "Facebook", "Twitch Clips", "Bilibili", "Pixiv", "DeviantArt",
    "Fur Affinity", "Imgur", "Newgrounds", "YouTube", "Spotify", "Pinterest"
];
for (const site of fixLinkSites) {
    addString(`Fix ${site} links`);
    addString(`${site} mirror service`);
}

const entries = {};
for (const tag of [...tags].sort()) {
    entries[`@tag/${tag}`] = tag;
}
for (const [name, title] of [...pluginTitles.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    entries[`@plugin/${name}`] = title;
}
for (const str of [...strings].sort()) {
    entries[str] = str;
}

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, JSON.stringify(entries, null, 2) + "\n", "utf8");
console.log(JSON.stringify({
    tags: tags.size,
    plugins: pluginTitles.size,
    strings: strings.size,
    totalKeys: Object.keys(entries).length,
    output: path.relative(ROOT, OUTPUT_PATH)
}, null, 2));
