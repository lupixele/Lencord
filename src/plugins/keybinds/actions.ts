/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { t } from "@api/i18n";
import { Settings } from "@api/Settings";
import { openSettingsTabModal, PluginsTab, ThemesTab } from "@components/settings";
import { IS_MAC } from "@utils/constants";
import { relaunch } from "@utils/native";
import { showToast } from "@webpack/common";

export interface Keybind {
    enabled: boolean;
    code: string;
    ctrl: boolean;
    shift: boolean;
    alt: boolean;
    meta: boolean;
}

export interface ToggleThemesOptions {
    toggleLocalAndOnlineThemes: boolean;
    toggleQuickCss: boolean;
    showToast: boolean;
}

export interface KeybindAction {
    id: string;
    name: string;
    description: string;
    defaultKeybind: Keybind;
    available?: () => boolean;
    run: (options: ToggleThemesOptions) => void;
}

const MODIFIER_CODES = new Set([
    "ControlLeft",
    "ControlRight",
    "ShiftLeft",
    "ShiftRight",
    "AltLeft",
    "AltRight",
    "MetaLeft",
    "MetaRight"
]);

const CODE_LABELS: Record<string, string> = {
    Backquote: "`",
    Minus: "-",
    Equal: "=",
    BracketLeft: "[",
    BracketRight: "]",
    Backslash: "\\",
    Semicolon: ";",
    Quote: "'",
    Comma: ",",
    Period: ".",
    Slash: "/",
    Space: "Space",
    Tab: "Tab",
    Enter: "Enter",
    ArrowUp: "Up",
    ArrowDown: "Down",
    ArrowLeft: "Left",
    ArrowRight: "Right",
    Insert: "Insert",
    Home: "Home",
    End: "End",
    PageUp: "PageUp",
    PageDown: "PageDown",
    Pause: "Pause",
    ScrollLock: "ScrollLock",
    CapsLock: "CapsLock",
    NumpadAdd: "Num +",
    NumpadSubtract: "Num -",
    NumpadMultiply: "Num *",
    NumpadDivide: "Num /",
    NumpadDecimal: "Num .",
    NumpadEnter: "Num Enter"
};

let recordingKeybind = false;

export function isRecordingKeybind() {
    return recordingKeybind;
}

export function setRecordingKeybind(value: boolean) {
    recordingKeybind = value;
}

export function isModifierCode(code: string) {
    return MODIFIER_CODES.has(code);
}

export function isFunctionKeyCode(code: string) {
    return /^F([1-9]|1\d|2[0-4])$/.test(code);
}

export function isEditableTarget(target: EventTarget | null) {
    if (!(target instanceof HTMLElement)) return false;

    return (
        target.isContentEditable ||
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT" ||
        target.getAttribute("role") === "textbox"
    );
}

export function formatKeyCode(code: string) {
    if (!code) return "";
    if (code.startsWith("Key")) return code.slice(3);
    if (code.startsWith("Digit")) return code.slice(5);
    if (code.startsWith("Numpad") && /^Numpad\d$/.test(code)) return `Num ${code.slice(6)}`;

    return CODE_LABELS[code] ?? code;
}

export function formatKeybind(kb?: Keybind) {
    if (!kb?.code) return t("Unbound");

    const parts: string[] = [];
    if (kb.ctrl) parts.push("Ctrl");
    if (kb.alt) parts.push(IS_MAC ? "Option" : "Alt");
    if (kb.shift) parts.push("Shift");
    if (kb.meta) parts.push(IS_MAC ? "Cmd" : "Meta");
    parts.push(formatKeyCode(kb.code));

    return parts.join(" + ");
}

export function areConfiguredThemesEnabled(options: Pick<ToggleThemesOptions, "toggleLocalAndOnlineThemes" | "toggleQuickCss">) {
    const { toggleLocalAndOnlineThemes, toggleQuickCss } = options;

    return (
        (toggleLocalAndOnlineThemes && Settings.useThemes) ||
        (toggleQuickCss && Settings.useQuickCss)
    );
}

export function toggleThemes(options: ToggleThemesOptions) {
    const { toggleLocalAndOnlineThemes, toggleQuickCss, showToast: shouldShowToast } = options;
    if (!toggleLocalAndOnlineThemes && !toggleQuickCss) return;

    const nextEnabled = !areConfiguredThemesEnabled(options);

    if (toggleLocalAndOnlineThemes) {
        Settings.useThemes = nextEnabled;
    }

    if (toggleQuickCss) {
        Settings.useQuickCss = nextEnabled;
    }

    if (shouldShowToast) {
        showToast({
            text: nextEnabled ? t("Themes enabled") : t("Themes disabled")
        });
    }
}

export function toggleQuickCss(shouldShowToast: boolean) {
    const nextEnabled = !Settings.useQuickCss;
    Settings.useQuickCss = nextEnabled;

    if (shouldShowToast) {
        showToast({
            text: nextEnabled ? t("QuickCSS enabled") : t("QuickCSS disabled")
        });
    }
}

export function cloneKeybind(kb: Keybind): Keybind {
    return {
        enabled: Boolean(kb.enabled),
        code: String(kb.code),
        ctrl: Boolean(kb.ctrl),
        shift: Boolean(kb.shift),
        alt: Boolean(kb.alt),
        meta: Boolean(kb.meta)
    };
}

export function createEmptyKeybind(): Keybind {
    return {
        enabled: false,
        code: "",
        ctrl: false,
        shift: false,
        alt: false,
        meta: false
    };
}

export const KEYBIND_ACTIONS: KeybindAction[] = [
    {
        id: "toggleThemes",
        name: "Toggle Themes",
        description: "Toggle Local Themes, Online Themes, and/or QuickCSS on or off.",
        defaultKeybind: {
            enabled: true,
            code: "KeyT",
            ctrl: !IS_MAC,
            shift: false,
            alt: true,
            meta: IS_MAC
        },
        available: () => !IS_USERSCRIPT,
        run: options => toggleThemes(options)
    },
    {
        id: "toggleQuickCss",
        name: "Toggle QuickCSS",
        description: "Toggle custom QuickCSS independently from themes.",
        defaultKeybind: createEmptyKeybind(),
        available: () => !IS_USERSCRIPT,
        run: options => toggleQuickCss(options.showToast)
    },
    {
        id: "openQuickCss",
        name: "Edit QuickCSS",
        description: "Open the Lencord QuickCSS editor.",
        defaultKeybind: createEmptyKeybind(),
        available: () => !IS_USERSCRIPT,
        run: () => VencordNative.quickCss.openEditor()
    },
    {
        id: "openThemes",
        name: "Open Themes Settings",
        description: "Open the Lencord Themes settings modal.",
        defaultKeybind: createEmptyKeybind(),
        run: () => openSettingsTabModal(ThemesTab)
    },
    {
        id: "openPlugins",
        name: "Open Plugins Settings",
        description: "Open the Lencord Plugins settings modal.",
        defaultKeybind: createEmptyKeybind(),
        run: () => openSettingsTabModal(PluginsTab)
    },
    {
        id: "relaunch",
        name: "Reload / Relaunch Discord",
        description: "Relaunch the desktop app or reload the page.",
        defaultKeybind: createEmptyKeybind(),
        run: () => relaunch()
    }
];

export function createDefaultKeybinds(): Record<string, Keybind> {
    return Object.fromEntries(
        KEYBIND_ACTIONS.map(action => [action.id, cloneKeybind(action.defaultKeybind)])
    );
}
