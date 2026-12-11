/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import * as DataStore from "@api/DataStore";
import { t, useT } from "@api/i18n";
import { updateMessage } from "@api/MessageUpdater";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { PencilIcon } from "@components/Icons";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { Channel, Message, RenderModalProps } from "@vencord/discord-types";
import { Menu, MessageStore, Modal, openModal, showToast, TextArea, useState } from "@webpack/common";

const DATA_KEY = "Lencord_localMessageEdits";
const localEdits = new Map<string, string>();

const makeKey = (channelId: string, messageId: string) => `${channelId}:${messageId}`;

function applyLocalEdit(channelId: string, messageId: string) {
    const text = localEdits.get(makeKey(channelId, messageId));
    if (text == null) return;
    updateMessage(channelId, messageId, { content: text });
}

async function saveEdits() {
    await DataStore.set(DATA_KEY, Object.fromEntries(localEdits));
}

function LocalEditModal({ message, channel, ...modalProps }: RenderModalProps & { message: Message; channel: Channel; }) {
    const { t } = useT();
    const key = makeKey(channel.id, message.id);
    const [text, setText] = useState(localEdits.get(key) ?? message.content ?? "");

    return (
        <Modal
            {...modalProps}
            title={t("Edit Message Locally")}
            subtitle={t("Changes are visible only on this client and are not sent to Discord.")}
            actions={[
                {
                    text: t("Reset Original"),
                    variant: "secondary",
                    disabled: !localEdits.has(key),
                    onClick: async () => {
                        localEdits.delete(key);
                        await saveEdits();
                        updateMessage(channel.id, message.id);
                        showToast({ text: t("Cleared local edit (reload channel to restore server text)"), variant: "default" });
                        modalProps.onClose();
                    }
                },
                {
                    text: t("Save Locally"),
                    variant: "primary",
                    onClick: async () => {
                        localEdits.set(key, text);
                        await saveEdits();
                        applyLocalEdit(channel.id, message.id);
                        modalProps.onClose();
                    }
                }
            ]}
        >
            <TextArea
                value={text}
                onChange={setText}
                rows={6}
                autoFocus
            />
        </Modal>
    );
}

const messageContextPatch: NavContextMenuPatchCallback = (children, { message, channel }: { message?: Message; channel?: Channel; }) => {
    if (!message?.id || !channel?.id) return;

    children.push(
        <Menu.MenuItem
            id="vc-local-message-edit"
            label={t("Edit Locally")}
            icon={PencilIcon}
            leadingAccessory={{ type: "icon", icon: PencilIcon }}
            action={() => openModal(props => <LocalEditModal {...props} message={message} channel={channel} />)}
        />
    );
};

function ClearLocalEditsButton() {
    const { t } = useT();
    return (
        <Button
            variant="dangerPrimary"
            onClick={async () => {
                localEdits.clear();
                await DataStore.del(DATA_KEY);
                showToast({ text: t("Cleared all local message edits"), variant: "success" });
            }}
        >
            {t("Clear All Saved Local Edits")}
        </Button>
    );
}

const settings = definePluginSettings({
    clearAll: {
        type: OptionType.COMPONENT,
        component: () => <ClearLocalEditsButton />
    }
});

export default definePlugin({
    name: "LocalMessageEdit",
    description: "Edit any message locally on your client only, persisted across restarts. Ported from Venus-Patches.",
    authors: [Devs.lupixele],
    tags: ["Chat", "Customisation", "Fun"],
    searchTerms: ["local edit", "client side edit", "fake edit"],
    settings,

    contextMenus: {
        "message": messageContextPatch
    },

    async start() {
        const stored = await DataStore.get<Record<string, string>>(DATA_KEY);
        if (stored && typeof stored === "object") {
            localEdits.clear();
            for (const [k, v] of Object.entries(stored)) {
                localEdits.set(k, v);
                const [cid, mid] = k.split(":");
                if (cid && mid && MessageStore.getMessage(cid, mid)) {
                    applyLocalEdit(cid, mid);
                }
            }
        }
    },

    flux: {
        LOAD_MESSAGES_SUCCESS({ channelId, messages }: { channelId: string; messages: Message[]; }) {
            setTimeout(() => {
                for (const m of messages) {
                    applyLocalEdit(channelId, m.id);
                }
            }, 0);
        },
        MESSAGE_UPDATE({ message }: { message: Partial<Message> & { id?: string; channel_id?: string; }; }) {
            if (message.id && message.channel_id) {
                setTimeout(() => applyLocalEdit(message.channel_id!, message.id!), 0);
            }
        }
    }
});
