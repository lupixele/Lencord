/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

import { createDefaultKeybinds, Keybind } from "./actions";
import { KeybindSettings } from "./KeybindSettings";

export const settings = definePluginSettings({
    toggleLocalAndOnlineThemes: {
        type: OptionType.BOOLEAN,
        description: "Include Local and Online Themes when using Toggle Themes",
        default: true
    },
    toggleQuickCss: {
        type: OptionType.BOOLEAN,
        description: "Include QuickCSS when using Toggle Themes",
        default: true
    },
    showToast: {
        type: OptionType.BOOLEAN,
        description: "Show a toast notification when toggling themes or QuickCSS",
        default: true
    },
    showHeaderButton: {
        type: OptionType.BOOLEAN,
        description: "Show a single-click Toggle Themes button in the Discord titlebar",
        default: true
    },
    keybinds: {
        type: OptionType.CUSTOM,
        default: createDefaultKeybinds() as Record<string, Keybind>
    },
    keybindList: {
        type: OptionType.COMPONENT,
        component: KeybindSettings
    }
});
