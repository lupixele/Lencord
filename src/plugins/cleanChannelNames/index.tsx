/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { Channel } from "@vencord/discord-types";
import { ChannelType } from "@vencord/discord-types/enums";

import { formatCleanChannelName } from "./cleaner";

const SLUG_CHANNEL_TYPES = new Set<number>([
    ChannelType.GUILD_TEXT,
    ChannelType.GUILD_ANNOUNCEMENT,
    ChannelType.GUILD_FORUM,
    ChannelType.GUILD_MEDIA,
    ChannelType.PUBLIC_THREAD,
    ChannelType.PRIVATE_THREAD,
    ChannelType.ANNOUNCEMENT_THREAD
]);

const TARGET_TYPES = new Set<number>([
    ...SLUG_CHANNEL_TYPES,
    ChannelType.GUILD_VOICE,
    ChannelType.GUILD_STAGE_VOICE,
    ChannelType.GUILD_CATEGORY
]);

const nameCache = new Map<string, string>();
let lastCacheKey = "";

const settings = definePluginSettings({
    stripEmoji: {
        type: OptionType.BOOLEAN,
        description: "Remove decorative emojis from channel names",
        default: true
    },
    stripSymbols: {
        type: OptionType.BOOLEAN,
        description: "Remove dividers and decorative Unicode symbols (┃, ✦, •, 「」, etc.)",
        default: true
    },
    plainFonts: {
        type: OptionType.BOOLEAN,
        description: "Convert stylized Unicode fonts and small caps back to normal ASCII letters",
        default: true
    },
    replaceDashes: {
        type: OptionType.BOOLEAN,
        description: "Replace hyphens with spaces in text/forum channel names",
        default: false
    }
});

export default definePlugin({
    name: "CleanChannelNames",
    description: "Strips emojis, dividers, and fancy Unicode fonts from server channel names, with optional spaces instead of dashes. Ported from Venus-Patches.",
    authors: [Devs.lupixele],
    tags: ["Appearance", "Servers", "Accessibility"],
    searchTerms: ["clean", "channel names", "emoji", "symbols", "strip", "spaces"],
    settings,

    patches: [
        {
            find: "UNREAD_IMPORTANT:",
            replacement: {
                match: /Children\.count.+?;(?=return\(0,\i\.jsxs?\)\(\i\.\i,{focusTarget:)(?<={channel:(\i),name:(\i),muted:\i.+?;)/,
                replace: (m, channel, channelName) => `${m}${channelName}=$self.cleanChannelName(${channel},${channelName});`
            }
        }
    ],

    cleanChannelName(channel: Channel | undefined, channelName: string): string {
        if (!channel || typeof channelName !== "string" || !channelName || !TARGET_TYPES.has(channel.type)) {
            return channelName;
        }

        const { stripEmoji, stripSymbols, plainFonts, replaceDashes } = settings.store;
        const keyVersion = `${Number(stripEmoji)}${Number(stripSymbols)}${Number(plainFonts)}${Number(replaceDashes)}`;
        if (keyVersion !== lastCacheKey) {
            nameCache.clear();
            lastCacheKey = keyVersion;
        }

        const isSlug = SLUG_CHANNEL_TYPES.has(channel.type);
        const cacheKey = `${isSlug ? "#" : "@"}${channelName}`;
        const cached = nameCache.get(cacheKey);
        if (cached !== undefined) return cached;

        const cleaned = formatCleanChannelName(channelName, isSlug, {
            stripEmoji,
            stripSymbols,
            plainFonts,
            replaceDashes
        });
        if (nameCache.size >= 1024) nameCache.clear();
        nameCache.set(cacheKey, cleaned);
        return cleaned;
    },

    stop() {
        nameCache.clear();
    }
});
