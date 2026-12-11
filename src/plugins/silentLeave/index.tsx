/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { t } from "@api/i18n";
import { definePluginSettings } from "@api/Settings";
import { NoEntrySignIcon } from "@components/Icons";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType } from "@utils/types";
import { Channel } from "@vencord/discord-types";
import { ChannelType } from "@vencord/discord-types/enums";
import { ChannelStore, Menu, NavigationRouter, RestAPI, SelectedChannelStore, showToast } from "@webpack/common";

const logger = new Logger("SilentLeave");

const settings = definePluginSettings({
    silentDefaultLeave: {
        type: OptionType.BOOLEAN,
        description: "Automatically make Discord's default Leave Group button silent for Group DMs",
        default: true
    }
});

async function leaveGroupSilently(channelId: string) {
    try {
        await RestAPI.del({
            url: `/channels/${channelId}`,
            query: { silent: true }
        });
        if (SelectedChannelStore.getChannelId() === channelId) {
            NavigationRouter.transitionTo("/channels/@me");
        }
        showToast({ text: t("Left group DM silently"), variant: "success" });
    } catch (err) {
        logger.error("Failed to leave group DM silently", err);
        showToast({ text: t("Failed to leave group DM silently"), variant: "critical" });
    }
}

const gdmContextPatch: NavContextMenuPatchCallback = (children, { channel }: { channel?: Channel; }) => {
    if (!channel || channel.type !== ChannelType.GROUP_DM) return;

    children.push(
        <Menu.MenuItem
            id="vc-silent-leave-gdm"
            label={t("Leave Group Silently")}
            color="danger"
            icon={NoEntrySignIcon}
            leadingAccessory={{ type: "icon", icon: NoEntrySignIcon }}
            action={() => void leaveGroupSilently(channel.id)}
        />
    );
};

export default definePlugin({
    name: "SilentLeave",
    description: "Leave group DMs silently without sending the \"left the group\" system message. Ported from Venus-Patches (based on SilentLeave by coder.gg).",
    authors: [Devs.lupixele],
    tags: ["Privacy", "Friends"],
    searchTerms: ["silent leave", "group dm", "gdm"],
    settings,

    contextMenus: {
        "gdm-context": gdmContextPatch
    },

    patches: [
        {
            find: "},closePrivateChannel(",
            replacement: {
                match: /(closePrivateChannel\((\i)\)\{)/,
                replace: "$1if($self.shouldLeaveSilently($2)){$self.leaveGroupSilently($2);return Promise.resolve();}"
            }
        }
    ],

    shouldLeaveSilently(channelId: string) {
        if (!settings.store.silentDefaultLeave) return false;
        return ChannelStore.getChannel(channelId)?.type === ChannelType.GROUP_DM;
    },

    leaveGroupSilently
});
