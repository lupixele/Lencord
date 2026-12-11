/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { managedStyleRootNode } from "@api/Styles";
import { Devs } from "@utils/constants";
import { createAndAppendStyle } from "@utils/css";
import definePlugin, { OptionType } from "@utils/types";

let styleEl: HTMLStyleElement | null = null;

function sanitizeHexColor(raw: string, fallback: string): string {
    const clean = raw.trim();
    return /^#[0-9a-f]{3,8}$/i.test(clean) ? clean : fallback;
}

function updateHighlightStyles() {
    if (!styleEl) return;

    const { mentionColor, mentionOpacity, replyColor, replyOpacity, barWidthPx } = settings.store;
    const mentionHex = sanitizeHexColor(mentionColor, "#faa61a");
    const replyHex = sanitizeHexColor(replyColor, "#5865f2");
    const width = Math.max(2, Math.min(10, Number(barWidthPx) || 3));

    const mentionAlpha = Math.max(0, Math.min(40, mentionOpacity)) / 100;
    const replyAlpha = Math.max(0, Math.min(40, replyOpacity)) / 100;

    styleEl.textContent = `
[class*="mentioned_"] {
    --background-mentioned: color-mix(in srgb, ${mentionHex} ${Math.round(mentionAlpha * 100)}%, transparent) !important;
    background-color: color-mix(in srgb, ${mentionHex} ${Math.round(mentionAlpha * 100)}%, transparent) !important;
}
[class*="mentioned_"]::before {
    background-color: ${mentionHex} !important;
    width: ${width}px !important;
}
[class*="replying_"] {
    background-color: color-mix(in srgb, ${replyHex} ${Math.round(replyAlpha * 100)}%, transparent) !important;
}
[class*="replying_"]::before {
    background-color: ${replyHex} !important;
    width: ${width}px !important;
}
[class*="repliedMessage_"] {
    border-left: ${width}px solid ${replyHex};
    padding-left: 6px;
}
`;
}

const settings = definePluginSettings({
    mentionColor: {
        type: OptionType.STRING,
        description: "Mention highlight color (hex, e.g. #faa61a)",
        default: "#faa61a",
        onChange: updateHighlightStyles
    },
    mentionOpacity: {
        type: OptionType.SLIDER,
        description: "Mention background tint opacity (%)",
        markers: [0, 5, 10, 15, 25, 40],
        default: 10,
        stickToMarkers: false,
        onChange: updateHighlightStyles
    },
    replyColor: {
        type: OptionType.STRING,
        description: "Reply highlight color (hex, e.g. #5865f2)",
        default: "#5865f2",
        onChange: updateHighlightStyles
    },
    replyOpacity: {
        type: OptionType.SLIDER,
        description: "Reply background tint opacity (%)",
        markers: [0, 5, 10, 15, 25, 40],
        default: 8,
        stickToMarkers: false,
        onChange: updateHighlightStyles
    },
    barWidthPx: {
        type: OptionType.SLIDER,
        description: "Left accent bar width (px)",
        markers: [2, 3, 4, 5, 6, 8],
        default: 3,
        stickToMarkers: true,
        onChange: updateHighlightStyles
    }
});

export default definePlugin({
    name: "MessageHighlights",
    description: "Customize highlight colors, tint opacity, and accent bar width for mentions and replies. Ported from Venus-Patches.",
    authors: [Devs.lupixele],
    tags: ["Appearance", "Customisation", "Chat"],
    searchTerms: ["highlight", "mention color", "reply color", "bar width"],
    settings,

    start() {
        styleEl = createAndAppendStyle("vc-message-highlights", managedStyleRootNode);
        updateHighlightStyles();
    },

    stop() {
        styleEl?.remove();
        styleEl = null;
    }
});
