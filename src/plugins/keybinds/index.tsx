/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { useT } from "@api/i18n";
import { useSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { PaintbrushIcon } from "@components/Icons";
import { Devs } from "@utils/constants";
import { classes } from "@utils/misc";
import definePlugin from "@utils/types";
import { findComponentByCodeLazy } from "@webpack";

import {
    formatKeybind,
    isEditableTarget,
    isFunctionKeyCode,
    isRecordingKeybind,
    KEYBIND_ACTIONS,
    toggleThemes
} from "./actions";
import { settings } from "./settings";

const HeaderBarIcon = findComponentByCodeLazy(".HEADER_BAR_BADGE_BOTTOM,", 'position:"bottom"');

function ThemeToggleHeaderButton() {
    const { t } = useT();
    const {
        showHeaderButton,
        toggleLocalAndOnlineThemes,
        toggleQuickCss,
        showToast,
        keybinds
    } = settings.use([
        "showHeaderButton",
        "toggleLocalAndOnlineThemes",
        "toggleQuickCss",
        "showToast",
        "keybinds"
    ]);
    const { useThemes, useQuickCss } = useSettings(["useThemes", "useQuickCss"]);

    if (IS_USERSCRIPT || !showHeaderButton) return null;

    const themesEnabled = (toggleLocalAndOnlineThemes && useThemes) || (toggleQuickCss && useQuickCss);
    const toggleAction = KEYBIND_ACTIONS[0];
    const kb = keybinds.toggleThemes ?? toggleAction.defaultKeybind;
    const shortcut = kb.enabled && kb.code ? formatKeybind(kb) : undefined;

    return (
        <HeaderBarIcon
            onClick={() => toggleThemes({ toggleLocalAndOnlineThemes, toggleQuickCss, showToast })}
            tooltip={themesEnabled ? t("Disable Themes") : t("Enable Themes")}
            tooltipKeyboardShortcut={shortcut}
            icon={({ colorClass }: { colorClass?: string; }) => (
                <PaintbrushIcon
                    width={18}
                    height={18}
                    className={classes(
                        "vc-keybinds-header-icon",
                        !themesEnabled && "vc-keybinds-header-icon-disabled",
                        colorClass
                    )}
                />
            )}
        />
    );
}

function getToggleOptions() {
    const { toggleLocalAndOnlineThemes, toggleQuickCss, showToast } = settings.store;
    return { toggleLocalAndOnlineThemes, toggleQuickCss, showToast };
}

function onKeyDown(e: KeyboardEvent) {
    if (e.repeat || isRecordingKeybind()) return;

    const { keybinds } = settings.store;
    const options = getToggleOptions();

    for (const action of KEYBIND_ACTIONS) {
        if (action.available && !action.available()) continue;

        const kb = keybinds[action.id] ?? action.defaultKeybind;
        if (!kb.enabled || !kb.code) continue;

        if (
            e.code !== kb.code ||
            e.ctrlKey !== kb.ctrl ||
            e.shiftKey !== kb.shift ||
            e.altKey !== kb.alt ||
            e.metaKey !== kb.meta
        ) {
            continue;
        }

        const hasCommandModifier = kb.ctrl || kb.alt || kb.meta;
        if (!hasCommandModifier && !isFunctionKeyCode(kb.code) && isEditableTarget(e.target)) {
            continue;
        }

        e.preventDefault();
        e.stopPropagation();
        action.run(options);
        break;
    }
}

export default definePlugin({
    name: "Keybinds",
    description: "Customizable keyboard shortcuts for Lencord actions, including toggling themes and QuickCSS",
    tags: ["Shortcuts", "Appearance", "Utility"],
    authors: [Devs.lupixele],
    requiresRestart: false,

    settings,

    patches: [
        {
            find: '?"BACK_FORWARD_NAVIGATION":',
            replacement: {
                match: /(trailing:.{0,150}?\{children:\[)/,
                replace: "$1$self.ThemeToggleButton(),"
            }
        }
    ],

    toolboxActions: {
        "Toggle Themes": () => toggleThemes(getToggleOptions())
    },

    ThemeToggleButton() {
        return (
            <ErrorBoundary key="vc-keybinds-theme-toggle" noop>
                <ThemeToggleHeaderButton />
            </ErrorBoundary>
        );
    },

    start() {
        document.addEventListener("keydown", onKeyDown, true);
    },

    stop() {
        document.removeEventListener("keydown", onKeyDown, true);
    }
});
