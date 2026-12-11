/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChatBarButton, ChatBarButtonFactory } from "@api/ChatButtons";
import { ApplicationCommandInputType, ApplicationCommandOptionType, findOption, sendBotMessage } from "@api/Commands";
import { t, useT } from "@api/i18n";
import { definePluginSettings } from "@api/Settings";
import { Paragraph } from "@components/Paragraph";
import { Devs } from "@utils/constants";
import { copyWithToast, getCurrentChannel, sendMessage } from "@utils/discord";
import { Logger } from "@utils/Logger";
import definePlugin, { IconComponent, OptionType } from "@utils/types";
import { RenderModalProps } from "@vencord/discord-types";
import { ChannelStore, MessageActions, Modal, openModal, PendingReplyStore, showToast, TextArea, UserStore, useState } from "@webpack/common";

import { splitMessageContent } from "./splitter";

const logger = new Logger("SplitLargeMessages");

let activeGeneration = 0;

const settings = definePluginSettings({
    delayMs: {
        type: OptionType.NUMBER,
        description: "Minimum delay between message parts in milliseconds",
        default: 650,
        min: 250,
        max: 10000
    },
    preserveReply: {
        type: OptionType.BOOLEAN,
        description: "Attach pending reply reference to the first split part",
        default: true
    }
});

function getCharLimit(): number {
    return UserStore.getCurrentUser()?.premiumType === 2 ? 4000 : 2000;
}

const SplitIcon: IconComponent = ({ width = 20, height = 20, className }) => (
    <svg width={width} height={height} viewBox="0 0 24 24" className={className} fill="currentColor">
        <path d="M4 5h16v2H4V5Zm0 4h10v2H4V9Zm0 4h16v2H4v-2Zm0 4h12v2H4v-2Z" />
    </svg>
);

async function sendChunkedMessage(channelId: string, fullText: string, includePendingReply = true) {
    const limit = getCharLimit();
    const chunks = splitMessageContent(fullText, limit);
    const channel = ChannelStore.getChannel(channelId);
    const slowmodeMs = (channel?.rateLimitPerUser ?? 0) * 1000;
    const gap = Math.max(settings.store.delayMs, slowmodeMs > 0 ? slowmodeMs + 200 : 0);
    const gen = activeGeneration;

    const pendingReply = includePendingReply ? PendingReplyStore.getPendingReply(channelId) : null;
    const baseReplyOptions = pendingReply ? MessageActions.getSendMessageOptionsForReply(pendingReply) : {};

    let sentCount = 0;
    for (let i = 0; i < chunks.length; i++) {
        if (activeGeneration !== gen) break;
        if (i > 0) {
            await new Promise(resolve => setTimeout(resolve, gap));
            if (activeGeneration !== gen) break;
        }
        try {
            await sendMessage(
                channelId,
                { content: chunks[i] },
                true,
                i === 0 ? baseReplyOptions : {}
            );
            sentCount++;
        } catch (err) {
            logger.error("Failed to send split part", err);
            const unsent = chunks.slice(sentCount).join("\n");
            if (unsent) {
                await copyWithToast(unsent, t("Sending interrupted — copied remaining parts to clipboard"));
            }
            return;
        }
    }
}

function LongMessageModal(modalProps: RenderModalProps) {
    const { t } = useT();
    const [text, setText] = useState("");
    const [sending, setSending] = useState(false);
    const limit = getCharLimit();
    const parts = text.trim() ? splitMessageContent(text, limit) : [];

    async function handleSend() {
        const channel = getCurrentChannel();
        if (!channel || !text.trim() || sending) return;
        setSending(true);
        modalProps.onClose();
        await sendChunkedMessage(channel.id, text, settings.store.preserveReply);
        showToast({ text: t("Sent {count} parts", { count: parts.length }), variant: "success" });
    }

    return (
        <Modal
            {...modalProps}
            title={t("Send Long Message")}
            subtitle={t("Splits automatically into {limit}-character parts while preserving formatting.", { limit })}
            actions={[
                {
                    text: t("Cancel"),
                    variant: "secondary",
                    onClick: modalProps.onClose
                },
                {
                    text: sending ? t("Sending...") : (parts.length > 1 ? t("Send ({count} parts)", { count: parts.length }) : t("Send")),
                    variant: "primary",
                    disabled: !text.trim() || sending,
                    onClick: handleSend
                }
            ]}
        >
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                <TextArea
                    value={text}
                    onChange={setText}
                    placeholder={t("Write or paste a message of any length...")}
                    rows={10}
                    autoFocus
                />
                <Paragraph size="xs" color="text-muted">
                    {t("{chars} characters • {parts} message parts (limit {limit}/part)", { chars: text.length, parts: parts.length, limit })}
                </Paragraph>
            </div>
        </Modal>
    );
}

const LongMessageChatButton: ChatBarButtonFactory = ({ isMainChat }) => {
    const { t } = useT();
    if (!isMainChat) return null;
    return (
        <ChatBarButton
            tooltip={t("Send Long Message (Auto-Split)")}
            onClick={() => openModal(props => <LongMessageModal {...props} />)}
        >
            <SplitIcon />
        </ChatBarButton>
    );
};

export default definePlugin({
    name: "SplitLargeMessages",
    description: "Splits messages exceeding the character limit into multiple formatted parts, with a Long Message modal and /long command. Ported from Venus-Patches.",
    authors: [Devs.lupixele],
    tags: ["Chat", "Utility", "Commands"],
    searchTerms: ["long", "split", "limit", "2000", "4000"],
    settings,

    chatBarButton: {
        icon: SplitIcon,
        render: LongMessageChatButton
    },

    commands: [
        {
            name: "long",
            description: "Send a long message split automatically into multiple parts",
            inputType: ApplicationCommandInputType.BUILT_IN,
            options: [
                {
                    name: "text",
                    description: "Message text (or leave empty to open the multi-line modal)",
                    type: ApplicationCommandOptionType.STRING,
                    required: false
                }
            ],
            execute(opts, ctx) {
                const text = findOption(opts, "text", "");
                if (!text.trim()) {
                    openModal(props => <LongMessageModal {...props} />);
                    return;
                }
                const limit = getCharLimit();
                const parts = splitMessageContent(text, limit);
                sendBotMessage(ctx.channel.id, {
                    content: t("Sending {count} message parts...", { count: parts.length })
                });
                void sendChunkedMessage(ctx.channel.id, text, settings.store.preserveReply);
            }
        }
    ],

    start() {
        activeGeneration++;
    },

    stop() {
        activeGeneration++;
    },

    onBeforeMessageSend(channelId, msg, options) {
        if (!msg?.content) return;
        const limit = getCharLimit();
        if (msg.content.length <= limit) return;

        const chunks = splitMessageContent(msg.content, limit);
        if (chunks.length < 2) return;

        msg.content = chunks[0];
        const rest = chunks.slice(1);
        const channel = ChannelStore.getChannel(channelId);
        const slowmodeMs = (channel?.rateLimitPerUser ?? 0) * 1000;
        const gap = Math.max(settings.store.delayMs, slowmodeMs > 0 ? slowmodeMs + 200 : 0);
        const gen = activeGeneration;

        void (async () => {
            const followOptions = {
                allowedMentions: options.allowedMentions
                    ? { parse: options.allowedMentions.parse, replied_user: options.allowedMentions.repliedUser }
                    : undefined,
                stickerIds: undefined
            };
            for (let i = 0; i < rest.length; i++) {
                await new Promise(resolve => setTimeout(resolve, gap));
                if (activeGeneration !== gen) {
                    await copyWithToast(rest.slice(i).join("\n"), "Split cancelled — copied remaining parts");
                    return;
                }
                try {
                    await sendMessage(channelId, { content: rest[i], tts: msg.tts }, true, followOptions);
                } catch (err) {
                    logger.error("Failed to send follow-up split part", err);
                    await copyWithToast(rest.slice(i).join("\n"), "Failed to send part — copied remainder to clipboard");
                    return;
                }
            }
        })();
    }
});
