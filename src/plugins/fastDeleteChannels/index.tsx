/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { t } from "@api/i18n";
import { definePluginSettings } from "@api/Settings";
import { DeleteIcon } from "@components/Icons";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType } from "@utils/types";
import { Channel } from "@vencord/discord-types";
import { ChannelType } from "@vencord/discord-types/enums";
import { Menu, PermissionsBits, PermissionStore, RestAPI, showToast } from "@webpack/common";

const logger = new Logger("FastDeleteChannels");

const EXCLUDED_TYPES = new Set<number>([
    ChannelType.DM,
    ChannelType.GROUP_DM,
    ChannelType.PUBLIC_THREAD,
    ChannelType.PRIVATE_THREAD,
    ChannelType.ANNOUNCEMENT_THREAD
]);

const settings = definePluginSettings({
    requireShiftKey: {
        type: OptionType.BOOLEAN,
        description: "Safety guard: require holding Shift when clicking Delete Channel (Instant)",
        default: false
    }
});

async function deleteChannelNow(channel: Channel) {
    try {
        await RestAPI.del({ url: `/channels/${channel.id}` });
        showToast({ text: t("Deleted #{channel}", { channel: channel.name }), variant: "success" });
    } catch (err) {
        logger.error("Failed to delete channel", err);
        showToast({ text: t("Failed to delete #{channel}", { channel: channel.name }), variant: "critical" });
    }
}

const channelContextPatch: NavContextMenuPatchCallback = (children, { channel }: { channel?: Channel; }) => {
    if (!channel?.guild_id || EXCLUDED_TYPES.has(channel.type)) return;
    if (!PermissionStore.can(PermissionsBits.MANAGE_CHANNELS, channel)) return;

    children.push(
        <Menu.MenuItem
            id="vc-fast-delete-channel"
            label={t("Delete Channel (Instant)")}
            color="danger"
            icon={DeleteIcon}
            leadingAccessory={{ type: "icon", icon: DeleteIcon }}
            action={e => {
                if (settings.store.requireShiftKey && !e.shiftKey) {
                    showToast({ text: t("Hold Shift while clicking Delete Channel (Instant) to confirm"), variant: "default" });
                    return;
                }
                void deleteChannelNow(channel);
            }}
        />
    );
};

export default definePlugin({
    name: "FastDeleteChannels",
    description: "Adds an instant Delete Channel option (no confirmation modal) to channel context menus when you have Manage Channels. There is no undo. Ported from Venus-Patches.",
    authors: [Devs.lupixele],
    tags: ["Servers", "Shortcuts", "Utility"],
    searchTerms: ["fast delete channel", "instant delete"],
    settings,

    contextMenus: {
        "channel-context": channelContextPatch
    }
});
