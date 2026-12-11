/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChatBarButton, ChatBarButtonFactory } from "@api/ChatButtons";
import { useT } from "@api/i18n";
import { definePluginSettings } from "@api/Settings";
import { managedStyleRootNode } from "@api/Styles";
import { Devs } from "@utils/constants";
import { createAndAppendStyle } from "@utils/css";
import definePlugin, { IconComponent, OptionType } from "@utils/types";
import { useState } from "@webpack/common";

let styleEl: HTMLStyleElement | null = null;
let isExpanded = false;

const settings = definePluginSettings({
    expandedHeightVh: {
        type: OptionType.SLIDER,
        description: "Expanded message bar height (% of viewport height)",
        markers: [35, 45, 55, 65, 75],
        default: 55,
        stickToMarkers: true,
        onChange: applyExpandedCss
    }
});

function applyExpandedCss() {
    if (!styleEl) return;
    if (!isExpanded) {
        styleEl.textContent = "";
        return;
    }

    const heightVh = settings.store.expandedHeightVh;
    styleEl.textContent = `
[class*="channelTextArea_"] [class*="scrollableContainer_"] {
    min-height: ${Math.max(25, heightVh - 10)}vh !important;
    max-height: ${heightVh}vh !important;
}
`;
}

const ExpandIcon: IconComponent = ({ width = 20, height = 20, className }) => (
    <svg width={width} height={height} viewBox="0 0 24 24" className={className} fill="currentColor">
        <path d="M4 9V4h5v2H6v3H4Zm14-3h-3V4h5v5h-2V6ZM6 15v3h3v2H4v-5h2Zm12 3v-3h2v5h-5v-2h3Z" />
    </svg>
);

const ExpandMessageBarButton: ChatBarButtonFactory = ({ isMainChat }) => {
    const { t } = useT();
    const [expanded, setExpanded] = useState(isExpanded);
    if (!isMainChat) return null;

    function toggle() {
        isExpanded = !isExpanded;
        setExpanded(isExpanded);
        applyExpandedCss();
    }

    return (
        <ChatBarButton
            tooltip={expanded ? t("Collapse Message Bar") : t("Expand Message Bar")}
            onClick={toggle}
        >
            <ExpandIcon />
        </ChatBarButton>
    );
};

export default definePlugin({
    name: "ExpandMessageBar",
    description: "Adds a toggle button to the chat bar that expands the message input box taller for writing longer messages. Ported from Venus-Patches.",
    authors: [Devs.lupixele],
    tags: ["Chat", "Customisation", "Utility"],
    searchTerms: ["expand bar", "tall composer", "textarea height"],
    settings,

    chatBarButton: {
        icon: ExpandIcon,
        render: ExpandMessageBarButton
    },

    start() {
        styleEl = createAndAppendStyle("vc-expand-message-bar", managedStyleRootNode);
        applyExpandedCss();
    },

    stop() {
        isExpanded = false;
        styleEl?.remove();
        styleEl = null;
    }
});
