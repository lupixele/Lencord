/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { useT } from "@api/i18n";
import { MessageDecorationProps } from "@api/MessageDecorations";
import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { GuildMemberStore, GuildRoleStore, GuildStore, PermissionsBits } from "@webpack/common";

type StaffKind = "owner" | "admin" | "manager" | "mod";

const LABELS: Record<StaffKind, string> = {
    owner: "Owner",
    admin: "Admin",
    manager: "Manager",
    mod: "Mod"
};

const tagCache = new Map<string, { kind: StaffKind | null; at: number; }>();

const settings = definePluginSettings({
    showOwner: {
        type: OptionType.BOOLEAN,
        description: "Show Owner tag",
        default: true
    },
    showCrown: {
        type: OptionType.BOOLEAN,
        description: "Include crown emoji on Owner tag",
        default: true
    },
    showAdmin: {
        type: OptionType.BOOLEAN,
        description: "Show Admin tag (Administrator permission)",
        default: true
    },
    showManager: {
        type: OptionType.BOOLEAN,
        description: "Show Manager tag (Manage Channels / Roles / Webhooks)",
        default: true
    },
    showMod: {
        type: OptionType.BOOLEAN,
        description: "Show Mod tag (Kick / Ban / Manage Messages / Timeout)",
        default: true
    },
    showInMemberList: {
        type: OptionType.BOOLEAN,
        description: "Also show staff tags in the member list",
        default: false
    }
});

function getStaffKind(guildId: string, userId: string): StaffKind | null {
    const key = `${guildId}:${userId}`;
    const now = Date.now();
    const cached = tagCache.get(key);
    if (cached && now - cached.at < 30_000) return cached.kind;

    let kind: StaffKind | null = null;
    const guild = GuildStore.getGuild(guildId);
    if (guild) {
        if (guild.ownerId === userId) {
            kind = "owner";
        } else {
            const member = GuildMemberStore.getMember(guildId, userId);
            if (member?.roles?.length) {
                let bits = 0n;
                for (const roleId of member.roles) {
                    const role = GuildRoleStore.getRole(guildId, roleId);
                    if (role?.permissions != null) {
                        bits |= BigInt(role.permissions);
                    }
                }
                const managerMask = PermissionsBits.MANAGE_CHANNELS | PermissionsBits.MANAGE_ROLES | PermissionsBits.MANAGE_WEBHOOKS;
                const modMask = PermissionsBits.KICK_MEMBERS | PermissionsBits.BAN_MEMBERS | PermissionsBits.MANAGE_MESSAGES | PermissionsBits.MODERATE_MEMBERS;

                if ((bits & PermissionsBits.ADMINISTRATOR) !== 0n) kind = "admin";
                else if ((bits & managerMask) !== 0n) kind = "manager";
                else if ((bits & modMask) !== 0n) kind = "mod";
            }
        }
    }

    if (tagCache.size > 2000) tagCache.clear();
    tagCache.set(key, { kind, at: now });
    return kind;
}

function isKindEnabled(kind: StaffKind): boolean {
    switch (kind) {
        case "owner": return settings.store.showOwner;
        case "admin": return settings.store.showAdmin;
        case "manager": return settings.store.showManager;
        case "mod": return settings.store.showMod;
    }
}

function StaffTagBadge({ guildId, userId }: { guildId?: string; userId?: string; }) {
    const { t } = useT();
    if (!guildId || !userId) return null;
    const kind = getStaffKind(guildId, userId);
    if (!kind || !isKindEnabled(kind)) return null;

    const label = t(LABELS[kind]);
    const text = kind === "owner" && settings.store.showCrown ? `👑 ${label}` : label;
    return <span className={`vc-staff-tag vc-staff-tag-${kind}`}>{text}</span>;
}

export default definePlugin({
    name: "StaffTags",
    description: "Shows Owner, Admin, Manager, and Mod tags next to staff names in chat and member lists. Ported from Venus-Patches (based on StaffTag by mwittrien).",
    authors: [Devs.lupixele],
    tags: ["Roles", "Appearance", "Servers"],
    searchTerms: ["staff", "mod", "admin", "manager", "owner", "badge"],
    settings,

    renderMessageDecoration(props: MessageDecorationProps) {
        const { message, channel } = props;
        if (!message?.author?.id || message.webhookId != null || !channel?.guild_id) return null;
        return <StaffTagBadge guildId={channel.guild_id} userId={message.author.id} />;
    },

    renderMemberListDecorator({ type, user, channel }: { type: "guild" | "dm"; user?: { id?: string; bot?: boolean; }; channel?: { guild_id?: string; }; }) {
        if (!settings.store.showInMemberList || type !== "guild" || !user?.id || user.bot || !channel?.guild_id) return null;
        return <StaffTagBadge guildId={channel.guild_id} userId={user.id} />;
    },

    stop() {
        tagCache.clear();
    }
});
