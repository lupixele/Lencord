/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { t } from "@api/i18n";
import { showNotification } from "@api/Notifications";
import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { makeRange, OptionType } from "@utils/types";
import type { MessageJSON } from "@vencord/discord-types";
import {
    ChannelRouter,
    ChannelStore,
    GuildStore,
    IconUtils,
    RelationshipStore,
    SelectedChannelStore,
    SelfPresenceStore,
    UserGuildSettingsStore,
    UserStore,
} from "@webpack/common";

type FilterMode = "all" | "dmsAndMentions" | "mentionsOnly";

const settings = definePluginSettings({
    filterMode: {
        type: OptionType.SELECT,
        description: "Which messages should show silent banners while on Do Not Disturb",
        options: [
            { label: "DMs, group DMs, replies, and mentions (Recommended)", value: "dmsAndMentions", default: true },
            { label: "Mentions and replies only", value: "mentionsOnly" },
            { label: "All unmuted messages", value: "all" },
        ],
    },
    respectMuted: {
        type: OptionType.BOOLEAN,
        description: "Do not show banners for muted servers, categories, or channels",
        default: true,
    },
    suppressInFocusedChannel: {
        type: OptionType.BOOLEAN,
        description: "Skip banners for the channel currently open in a focused window",
        default: true,
    },
    ignoreBots: {
        type: OptionType.BOOLEAN,
        description: "Ignore messages from bots and webhooks",
        default: false,
    },
    cooldownSeconds: {
        type: OptionType.SLIDER,
        description: "Minimum seconds between consecutive DND banners",
        markers: makeRange(0, 10, 2),
        default: 1,
        stickToMarkers: false,
    },
    noPersistNotification: {
        type: OptionType.BOOLEAN,
        description: "Keep DND banners out of Lencord's Notification Log",
        default: true,
    },
});

type GatewayAuthor = MessageJSON["author"] & {
    bot?: boolean;
    global_name?: string | null;
};

type GatewayMessage = MessageJSON & {
    author: GatewayAuthor;
    webhook_id?: string | null;
    sticker_items?: Array<{ id: string; name: string; }>;
};

let lastBannerAt = 0;

interface MessageCreateFluxEvent {
    type: "MESSAGE_CREATE";
    optimistic?: boolean;
    message: GatewayMessage;
}

function getAuthorAvatarUrl(message: GatewayMessage): string | undefined {
    const cachedUser = message.author?.id ? UserStore.getUser(message.author.id) : undefined;
    if (cachedUser) {
        return IconUtils.getUserAvatarURL(cachedUser, true, 128);
    }

    if (message.author?.id && message.author?.avatar) {
        return `https://cdn.discordapp.com/avatars/${message.author.id}/${message.author.avatar}.png?size=128`;
    }

    return undefined;
}

function formatMessagePreview(message: GatewayMessage): string {
    const trimmed = message.content?.trim();
    if (trimmed) {
        return trimmed.length > 180 ? `${trimmed.slice(0, 177)}...` : trimmed;
    }

    if (message.attachments?.length) {
        return message.attachments.length === 1
            ? t("Sent an attachment: {name}", { name: message.attachments[0].filename })
            : t("Sent {count} attachments", { count: message.attachments.length });
    }

    if (message.sticker_items?.length) {
        return t("Sent a sticker: {name}", { name: message.sticker_items[0].name });
    }

    if (message.embeds?.length) {
        return message.embeds[0].title || t("Sent an embed");
    }

    return t("Sent a message");
}

export default definePlugin({
    name: "DnDBanners",
    authors: [Devs.lupixele, Devs.VenusPatches],
    description: "Shows silent in-app notification banners for new messages while your status is set to Do Not Disturb.",
    tags: ["Notifications", "Chat"],
    settings,

    flux: {
        MESSAGE_CREATE(ev: MessageCreateFluxEvent) {
            if (ev.optimistic) return;
            if (SelfPresenceStore.getStatus() !== "dnd") return;

            const { message } = ev;
            if (!message?.channel_id || !message.author?.id) return;

            const currentUser = UserStore.getCurrentUser();
            if (currentUser && message.author.id === currentUser.id) return;
            if (settings.store.ignoreBots && (message.author.bot || Boolean(message.webhook_id))) return;
            if (RelationshipStore.isBlockedOrIgnored(message.author.id)) return;

            const channel = ChannelStore.getChannel(message.channel_id);
            if (!channel) return;

            if (
                settings.store.suppressInFocusedChannel &&
                document.hasFocus() &&
                SelectedChannelStore.getChannelId() === channel.id
            ) {
                return;
            }

            if (
                settings.store.respectMuted &&
                channel.guild_id &&
                (UserGuildSettingsStore.isGuildOrCategoryOrChannelMuted(channel.guild_id, channel.id) ||
                    UserGuildSettingsStore.isChannelMuted(channel.guild_id, channel.id))
            ) {
                return;
            }

            const isDirectOrGroup = channel.isPrivate();
            const isMentioned = Boolean(
                message.mention_everyone ||
                (currentUser && message.mentions?.some(user => user.id === currentUser.id)) ||
                (currentUser && message.referenced_message?.author?.id === currentUser.id)
            );

            const mode = settings.store.filterMode as FilterMode;
            if (mode === "mentionsOnly" && !isMentioned) return;
            if (mode === "dmsAndMentions" && !isDirectOrGroup && !isMentioned) return;

            const now = Date.now();
            const cooldownMs = Math.max(0, settings.store.cooldownSeconds) * 1000;
            if (now - lastBannerAt < cooldownMs) return;
            lastBannerAt = now;

            const authorName = message.author.global_name || message.author.globalName || message.author.username || t("Unknown User");
            const guild = channel.guild_id ? GuildStore.getGuild(channel.guild_id) : undefined;
            const locationLabel = guild
                ? `${guild.name} (#${channel.name || "channel"})`
                : channel.isMultiUserDM()
                    ? channel.name || t("Group DM")
                    : t("Direct Message");

            void showNotification({
                title: `${authorName} — ${locationLabel}`,
                body: formatMessagePreview(message),
                icon: getAuthorAvatarUrl(message),
                noPersist: settings.store.noPersistNotification,
                onClick: () => {
                    window.focus();
                    ChannelRouter.transitionToChannel(channel.id);
                },
            });
        },
    },
});
