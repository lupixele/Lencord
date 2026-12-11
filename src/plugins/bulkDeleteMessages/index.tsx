/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { t, useT } from "@api/i18n";
import { MessageDecorationProps } from "@api/MessageDecorations";
import { updateMessage } from "@api/MessageUpdater";
import { currentNotice, NoticeColors, showNotice } from "@api/Notices";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { DeleteIcon } from "@components/Icons";
import { Paragraph } from "@components/Paragraph";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType } from "@utils/types";
import { Channel, Message } from "@vencord/discord-types";
import {
    AuthenticationStore,
    ChannelStore,
    Menu,
    MessageActions,
    MessageStore,
    Modal,
    openModal,
    PermissionsBits,
    PermissionStore,
    showToast,
    useEffect,
    useState
} from "@webpack/common";

interface SelectedMessageEntry {
    id: string;
    channelId: string;
    preview: string;
}

const logger = new Logger("BulkDeleteMessages");
const selectedMessages = new Map<string, SelectedMessageEntry>();
const uiListeners = new Set<() => void>();
let deleteRunId = 0;
let activeNoticeDismiss: (() => void) | null = null;

const settings = definePluginSettings({
    delayMs: {
        type: OptionType.NUMBER,
        description: "Delay between deletes in milliseconds (prevents rate limits)",
        default: 1050,
        min: 300,
        max: 5000
    },
    alwaysShowPopoverButton: {
        type: OptionType.BOOLEAN,
        description: "Always show the Bulk Select hover button on deletable messages (off = only when at least 1 message is selected)",
        default: false
    }
});

function notifyListeners() {
    uiListeners.forEach(fn => fn());
    refreshNotice();
}

function canDeleteMessage(msg: Message, channel?: Channel): boolean {
    if (!msg?.id || (msg as any).deleted) return false;
    const currentId = AuthenticationStore.getId();
    if (msg.author?.id === currentId) return true;
    const targetChannel = channel ?? ChannelStore.getChannel(msg.channel_id);
    if (!targetChannel?.guild_id) return false;
    return PermissionStore.can(PermissionsBits.MANAGE_MESSAGES, targetChannel);
}

function toggleMessageSelection(msg: Message, channel?: Channel) {
    if (!canDeleteMessage(msg, channel)) return;
    if (selectedMessages.has(msg.id)) {
        selectedMessages.delete(msg.id);
    } else {
        selectedMessages.set(msg.id, {
            id: msg.id,
            channelId: msg.channel_id,
            preview: msg.content?.trim() || (msg.attachments?.length ? t("[{count} attachment(s)]", { count: msg.attachments.length }) : t("[Embed / Media]"))
        });
    }
    updateMessage(msg.channel_id, msg.id);
    notifyListeners();
}

function clearSelections() {
    const entries = Array.from(selectedMessages.values());
    selectedMessages.clear();
    for (const entry of entries) {
        updateMessage(entry.channelId, entry.id);
    }
    notifyListeners();
}

function selectDeletableRange(anchorMsg: Message, channel: Channel, direction: "below" | "above") {
    const list = MessageStore.getMessages(channel.id)?._array as Message[] | undefined;
    if (!list?.length) return;
    const idx = list.findIndex(m => m.id === anchorMsg.id);
    if (idx < 0) return;

    const slice = direction === "below" ? list.slice(idx) : list.slice(0, idx + 1);
    let added = 0;
    for (const m of slice) {
        if (canDeleteMessage(m, channel) && !selectedMessages.has(m.id)) {
            selectedMessages.set(m.id, {
                id: m.id,
                channelId: m.channel_id,
                preview: m.content?.trim() || t("[Attachment / Embed]")
            });
            updateMessage(m.channel_id, m.id);
            added++;
        }
    }
    if (added > 0) {
        showToast({ text: t("Selected {count} deletable messages", { count: added }), variant: "success" });
        notifyListeners();
    } else {
        showToast({ text: t("No additional deletable messages found in that direction"), variant: "default" });
    }
}

function refreshNotice() {
    const noticePrefix = "Bulk Delete: ";
    if (selectedMessages.size === 0) {
        activeNoticeDismiss?.();
        activeNoticeDismiss = null;
        return;
    }
    if (typeof currentNotice?.message === "string" && currentNotice.message.startsWith(noticePrefix)) {
        return;
    }
    showNotice({
        message: `${noticePrefix}${t("Messages selected across chats.")}`,
        buttonText: t("Review & Delete ({count})", { count: selectedMessages.size }),
        color: NoticeColors.DANGER,
        callback({ dismiss }) {
            activeNoticeDismiss = dismiss;
            openBulkDeleteModal();
        }
    });
}

function BulkDeleteModal({ onClose }: { onClose: () => void; }) {
    const { t } = useT();
    const [, setTick] = useState(0);
    const [running, setRunning] = useState(false);
    const [progress, setProgress] = useState(0);
    const [total, setTotal] = useState(0);

    useEffect(() => {
        const listener = () => setTick(t => t + 1);
        uiListeners.add(listener);
        return () => void uiListeners.delete(listener);
    }, []);

    const items = Array.from(selectedMessages.values());

    async function handleDeleteAll() {
        if (!items.length || running) return;
        const myRun = ++deleteRunId;
        setRunning(true);
        setProgress(0);
        setTotal(items.length);

        let deleted = 0;
        let failed = 0;
        for (let i = 0; i < items.length; i++) {
            if (deleteRunId !== myRun) break;
            const entry = items[i];
            try {
                await MessageActions.deleteMessage(entry.channelId, entry.id);
                selectedMessages.delete(entry.id);
                deleted++;
            } catch (err) {
                failed++;
                logger.warn(`Failed to delete ${entry.id}:`, err);
            }
            setProgress(i + 1);
            notifyListeners();
            if (i + 1 < items.length && deleteRunId === myRun) {
                await new Promise(resolve => setTimeout(resolve, settings.store.delayMs));
            }
        }

        setRunning(false);
        showToast({
            text: failed
                ? t("Deleted {deleted} messages ({failed} failed)", { deleted, failed })
                : t("Deleted {deleted} messages", { deleted }),
            variant: failed ? "critical" : "success"
        });
        if (selectedMessages.size === 0) onClose();
    }

    return (
        <Modal
            transitionState={1}
            onClose={() => {
                if (running) deleteRunId++;
                onClose();
            }}
            title={t("Bulk Delete ({count} selected)", { count: items.length })}
            subtitle={running ? t("Deleting {progress} / {total}...", { progress, total }) : t("Review selected messages across channels before deleting. This cannot be undone.")}
            actions={[
                {
                    text: t("Clear Selection"),
                    variant: "secondary",
                    disabled: running || items.length === 0,
                    onClick: () => {
                        clearSelections();
                        onClose();
                    }
                },
                {
                    text: running ? t("Stop ({progress}/{total})", { progress, total }) : t("Delete ({count})", { count: items.length }),
                    variant: "critical-primary",
                    disabled: items.length === 0 && !running,
                    onClick: () => {
                        if (running) {
                            deleteRunId++;
                            setRunning(false);
                        } else {
                            void handleDeleteAll();
                        }
                    }
                }
            ]}
        >
            <div className="vc-bulk-delete-list">
                {items.map(item => (
                    <div key={item.id} className="vc-bulk-delete-item">
                        <span className="vc-bulk-delete-preview">{item.preview}</span>
                        <Button
                            size="min"
                            variant="secondary"
                            disabled={running}
                            onClick={() => {
                                selectedMessages.delete(item.id);
                                updateMessage(item.channelId, item.id);
                                notifyListeners();
                            }}
                        >
                            {t("Remove")}
                        </Button>
                    </div>
                ))}
                {items.length === 0 && <Paragraph>{t("No messages currently selected.")}</Paragraph>}
            </div>
        </Modal>
    );
}

function openBulkDeleteModal() {
    openModal(props => <BulkDeleteModal onClose={props.onClose} />);
}

function SelectedDecoration({ message, channel }: MessageDecorationProps) {
    const { t } = useT();
    const [, setTick] = useState(0);

    useEffect(() => {
        const listener = () => setTick(tick => tick + 1);
        uiListeners.add(listener);
        return () => void uiListeners.delete(listener);
    }, []);

    if (!selectedMessages.has(message.id)) return null;

    return (
        <span
            className="vc-bulk-delete-badge"
            title={t("Click to remove from bulk delete selection")}
            onClick={e => {
                e.stopPropagation();
                toggleMessageSelection(message, channel);
            }}
        >
            {t("SELECTED")}
        </span>
    );
}

const messageMenuPatch: NavContextMenuPatchCallback = (children, { message, channel }: { message?: Message; channel?: Channel; }) => {
    if (!message || !channel || !canDeleteMessage(message, channel)) return;
    const isSelected = selectedMessages.has(message.id);

    children.push(
        <Menu.MenuItem
            id="vc-bulk-delete-toggle"
            label={isSelected ? t("Deselect from Bulk Delete") : t("Select for Bulk Delete")}
            icon={DeleteIcon}
            leadingAccessory={{ type: "icon", icon: DeleteIcon }}
            action={() => toggleMessageSelection(message, channel)}
        />,
        <Menu.MenuItem
            id="vc-bulk-delete-below"
            label={t("Bulk Select Deletable Below")}
            action={() => selectDeletableRange(message, channel, "below")}
        />
    );

    if (selectedMessages.size > 0) {
        children.push(
            <Menu.MenuItem
                id="vc-bulk-delete-run"
                label={t("Bulk Delete Selected ({count})", { count: selectedMessages.size })}
                color="danger"
                action={openBulkDeleteModal}
            />
        );
    }
};

export default definePlugin({
    name: "BulkDeleteMessages",
    description: "Select and bulk delete multiple messages across channels and DMs with rate-limit-safe queuing. Ported from Venus-Patches.",
    authors: [Devs.lupixele],
    tags: ["Chat", "Utility"],
    searchTerms: ["bulk", "mass delete", "clear messages", "purge"],
    settings,

    contextMenus: {
        "message": messageMenuPatch
    },

    messagePopoverButton: {
        icon: DeleteIcon,
        render(msg) {
            if (!canDeleteMessage(msg)) return null;
            if (!settings.store.alwaysShowPopoverButton && selectedMessages.size === 0) return null;
            const isSelected = selectedMessages.has(msg.id);
            return {
                label: isSelected ? "Deselect Bulk Delete" : "Select for Bulk Delete",
                icon: DeleteIcon,
                dangerous: isSelected,
                onClick: () => toggleMessageSelection(msg)
            };
        }
    },

    renderMessageDecoration: props => <SelectedDecoration {...props} />,

    flux: {
        LOGOUT() {
            deleteRunId++;
            clearSelections();
        },
        MESSAGE_DELETE({ id }: { id: string; }) {
            if (selectedMessages.delete(id)) {
                notifyListeners();
            }
        }
    },

    stop() {
        deleteRunId++;
        clearSelections();
    }
});
