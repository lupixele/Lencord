/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import * as DataStore from "@api/DataStore";
import { t, useT } from "@api/i18n";
import { showNotification } from "@api/Notifications";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { EyeIcon, LogIcon } from "@components/Icons";
import { Paragraph } from "@components/Paragraph";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { Message, User } from "@vencord/discord-types";
import {
    AuthenticationStore,
    ChannelRouter,
    ChannelStore,
    GuildStore,
    Menu,
    Modal,
    openModal,
    PresenceStore,
    RelationshipStore,
    SelectedChannelStore,
    showToast,
    UsernameUtils,
    UserStore,
    useState,
    WindowStore
} from "@webpack/common";

interface ActivityLogEntry {
    id: string;
    at: number;
    userId: string;
    name: string;
    kind: "status" | "typing" | "message";
    detail: string;
    channelId?: string;
}

const DATA_KEY = "Lencord_watchedUsers";
const MAX_LOG = 150;

const watchedUsers = new Set<string>();
const lastStatus = new Map<string, string>();
const typingCooldown = new Map<string, number>();
const activityLog: ActivityLogEntry[] = [];

const settings = definePluginSettings({
    watchAllFriends: {
        type: OptionType.BOOLEAN,
        description: "Watch all friends automatically (in addition to individually watched users)",
        default: false
    },
    notifyStatus: {
        type: OptionType.BOOLEAN,
        description: "Notify when watched users change online status",
        default: true
    },
    notifyTyping: {
        type: OptionType.BOOLEAN,
        description: "Notify when watched users start typing",
        default: false
    },
    notifyMessage: {
        type: OptionType.BOOLEAN,
        description: "Notify when watched users send a message",
        default: true
    },
    ignoreFocusedChannel: {
        type: OptionType.BOOLEAN,
        description: "Skip typing/message notifications for the channel you are currently looking at",
        default: true
    },
    typingCooldownSec: {
        type: OptionType.NUMBER,
        description: "Minimum seconds between typing alerts per user/channel",
        default: 20,
        min: 5,
        max: 300
    },
    openLog: {
        type: OptionType.COMPONENT,
        component: () => <OpenActivityLogButton />
    }
});

function OpenActivityLogButton() {
    const { t } = useT();
    return (
        <Button onClick={() => openModal(props => <ActivityLogModal onClose={props.onClose} />)}>
            {t("View Activity Log ({count})", { count: activityLog.length })}
        </Button>
    );
}

function isWatched(userId: string): boolean {
    if (!userId || userId === AuthenticationStore.getId()) return false;
    if (watchedUsers.has(userId)) return true;
    return settings.store.watchAllFriends && RelationshipStore.isFriend(userId);
}

function addLogEntry(entry: Omit<ActivityLogEntry, "id" | "at">) {
    activityLog.unshift({
        ...entry,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        at: Date.now()
    });
    if (activityLog.length > MAX_LOG) activityLog.length = MAX_LOG;
}

function getDisplayName(userId: string, fallbackUser?: User): string {
    const u = fallbackUser ?? UserStore.getUser(userId);
    if (!u) return userId;
    return RelationshipStore.getNickname(userId) || UsernameUtils.getName(u);
}

function describePlace(channelId?: string): string {
    if (!channelId) return "";
    const ch = ChannelStore.getChannel(channelId);
    if (!ch) return "";
    if (ch.isDM()) return t("Direct Message");
    if (ch.isGroupDM()) return ch.name || t("Group DM");
    const guild = ch.guild_id ? GuildStore.getGuild(ch.guild_id) : null;
    return guild ? `${guild.name} #${ch.name}` : `#${ch.name}`;
}

function isViewingChannel(channelId?: string): boolean {
    return Boolean(
        settings.store.ignoreFocusedChannel &&
        channelId &&
        WindowStore.isFocused() &&
        SelectedChannelStore.getChannelId() === channelId
    );
}

function ActivityLogModal({ onClose }: { onClose: () => void; }) {
    const { t } = useT();
    const [, setTick] = useState(0);

    return (
        <Modal
            transitionState={1}
            onClose={onClose}
            title={t("Watched User Activity Log")}
            subtitle={settings.store.watchAllFriends
                ? t("{count} individually watched users + all friends", { count: watchedUsers.size })
                : t("{count} individually watched users", { count: watchedUsers.size })}
            actions={[
                {
                    text: t("Clear Log"),
                    variant: "secondary",
                    disabled: activityLog.length === 0,
                    onClick: () => {
                        activityLog.length = 0;
                        setTick(tick => tick + 1);
                    }
                },
                {
                    text: t("Close"),
                    variant: "primary",
                    onClick: onClose
                }
            ]}
        >
            <div style={{ display: "flex", flexDirection: "column", gap: "6px", maxHeight: "320px", overflowY: "auto" }}>
                {activityLog.length === 0 && (
                    <Paragraph size="sm" color="text-muted">
                        {t("No watched user events recorded yet. Right-click any user and choose Watch Activity.")}
                    </Paragraph>
                )}
                {activityLog.map(item => (
                    <div
                        key={item.id}
                        style={{
                            padding: "6px 8px",
                            borderRadius: "6px",
                            background: "var(--background-secondary)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "8px"
                        }}
                    >
                        <div>
                            <Paragraph size="sm"><strong>{item.name}</strong> — {item.detail}</Paragraph>
                            <Paragraph size="xs" color="text-muted">
                                {new Date(item.at).toLocaleTimeString()}
                            </Paragraph>
                        </div>
                        {item.channelId && (
                            <Button
                                size="min"
                                variant="secondary"
                                onClick={() => {
                                    ChannelRouter.transitionToChannel(item.channelId!);
                                    onClose();
                                }}
                            >
                                {t("Jump")}
                            </Button>
                        )}
                    </div>
                ))}
            </div>
        </Modal>
    );
}

async function toggleWatchUser(user: User) {
    if (watchedUsers.has(user.id)) {
        watchedUsers.delete(user.id);
        showToast({ text: t("Stopped watching {user}", { user: getDisplayName(user.id, user) }), variant: "default" });
    } else {
        watchedUsers.add(user.id);
        lastStatus.set(user.id, PresenceStore.getStatus(user.id) ?? "offline");
        showToast({ text: t("Watching activity for {user}", { user: getDisplayName(user.id, user) }), variant: "success" });
    }
    await DataStore.set(DATA_KEY, Array.from(watchedUsers));
}

const userContextPatch: NavContextMenuPatchCallback = (children, { user }: { user?: User; }) => {
    if (!user?.id || user.id === AuthenticationStore.getId()) return;
    const watching = watchedUsers.has(user.id);

    children.push(
        <Menu.MenuItem
            id="vc-watch-user-activity"
            label={watching ? t("Stop Watching Activity") : t("Watch Activity")}
            icon={watching ? EyeIcon : LogIcon}
            leadingAccessory={{ type: "icon", icon: watching ? EyeIcon : LogIcon }}
            action={() => void toggleWatchUser(user)}
        />
    );
};

export default definePlugin({
    name: "UserActivityNotifications",
    description: "Notifies and logs when watched users/friends change status, type, or send a message. Ported from Venus-Patches (based on UserNotif by cywrx and coder.gg).",
    authors: [Devs.lupixele],
    tags: ["Notifications", "Friends", "Activity"],
    searchTerms: ["user activity", "stalker", "friend online", "typing alert", "usernotif"],
    settings,

    contextMenus: {
        "user-context": userContextPatch
    },

    async start() {
        const saved = await DataStore.get<string[]>(DATA_KEY);
        if (Array.isArray(saved)) {
            watchedUsers.clear();
            saved.forEach(id => watchedUsers.add(id));
        }
        lastStatus.clear();
        for (const id of watchedUsers) {
            lastStatus.set(id, PresenceStore.getStatus(id) ?? "offline");
        }
    },

    stop() {
        lastStatus.clear();
        typingCooldown.clear();
    },

    flux: {
        CONNECTION_OPEN() {
            lastStatus.clear();
            for (const id of watchedUsers) {
                lastStatus.set(id, PresenceStore.getStatus(id) ?? "offline");
            }
        },

        PRESENCE_UPDATE({ user, status }: { user?: { id?: string; }; status?: string; }) {
            const userId = user?.id;
            if (!settings.store.notifyStatus || !userId || !status || !isWatched(userId)) return;

            const prev = lastStatus.get(userId);
            lastStatus.set(userId, status);
            if (prev === undefined || prev === status) return;

            const displayName = getDisplayName(userId);
            const detail = t("Status: {prev} -> {next}", { prev, next: status });
            addLogEntry({ userId, name: displayName, kind: "status", detail });

            const fullUser = UserStore.getUser(userId);
            showNotification({
                title: t("{user} is now {status}", { user: displayName, status }),
                body: t("Previous status: {prev}", { prev }),
                icon: fullUser?.getAvatarURL(undefined, 128, false)
            });
        },

        TYPING_START({ channelId, userId }: { channelId: string; userId: string; }) {
            if (!settings.store.notifyTyping || !isWatched(userId) || isViewingChannel(channelId)) return;

            const key = `${userId}:${channelId}`;
            const now = Date.now();
            const cooldownMs = settings.store.typingCooldownSec * 1000;
            if (now - (typingCooldown.get(key) ?? 0) < cooldownMs) return;
            typingCooldown.set(key, now);

            const displayName = getDisplayName(userId);
            const place = describePlace(channelId);
            const detail = place ? t("Typing in {place}", { place }) : t("Typing");
            addLogEntry({ userId, name: displayName, kind: "typing", detail, channelId });

            const fullUser = UserStore.getUser(userId);
            showNotification({
                title: t("{user} is typing", { user: displayName }),
                body: place || t("Open chat"),
                icon: fullUser?.getAvatarURL(undefined, 128, false),
                onClick: () => ChannelRouter.transitionToChannel(channelId)
            });
        },

        MESSAGE_CREATE({ channelId, message, optimistic }: { channelId: string; message?: Message; optimistic?: boolean; }) {
            if (optimistic || !settings.store.notifyMessage || !message?.author?.id) return;
            const userId = message.author.id;
            if (!isWatched(userId) || isViewingChannel(channelId)) return;

            const displayName = getDisplayName(userId, message.author);
            const place = describePlace(channelId);
            const preview = message.content?.trim() || t("[Attachment / Embed]");
            const detail = `${place ? `[${place}] ` : ""}${preview}`;
            addLogEntry({ userId, name: displayName, kind: "message", detail, channelId });

            const fullUser = UserStore.getUser(userId) ?? message.author;
            showNotification({
                title: `${displayName}${place ? ` • ${place}` : ""}`,
                body: preview.slice(0, 140),
                icon: fullUser?.getAvatarURL(undefined, 128, false),
                onClick: () => ChannelRouter.transitionToChannel(channelId)
            });
        }
    }
});
