/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ApplicationCommandInputType, ApplicationCommandOptionType, findOption, sendBotMessage } from "@api/Commands";
import * as DataStore from "@api/DataStore";
import { t, useT } from "@api/i18n";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Paragraph } from "@components/Paragraph";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType } from "@utils/types";
import { FluxStore } from "@vencord/discord-types";
import { findByPropsLazy, findStoreLazy } from "@webpack";
import { GuildStore, InviteActions, Modal, NavigationRouter, openModal, showToast, TextInput, useEffect, useState } from "@webpack/common";

const logger = new Logger("GuildLurk");
const DATA_KEY = "Lencord_guildLurkRecent";

const GuildActions = findByPropsLazy("joinGuild") as {
    joinGuild(guildId: string, opts?: { lurker?: boolean; }): Promise<unknown>;
};

const LurkingStore = findStoreLazy("LurkingStore") as FluxStore & {
    isLurking?(guildId: string): boolean;
};

function parseServerTarget(raw: string): { id?: string; code?: string; } | null {
    const value = raw.trim();
    if (!value) return null;
    if (/^\d{17,20}$/.test(value)) return { id: value };

    const channelMatch = /discord(?:app)?\.com\/channels\/(\d{17,20})/i.exec(value);
    if (channelMatch) return { id: channelMatch[1] };

    const inviteMatch = /^(?:https?:\/\/)?(?:www\.|canary\.|ptb\.)?(?:discord(?:app)?\.com\/invite|discord\.gg)\/([A-Za-z0-9-]{2,32})\/?(?:[?#].*)?$/i.exec(value);
    if (inviteMatch) return { code: inviteMatch[1] };

    return /^[A-Za-z0-9-]{2,32}$/.test(value) ? { code: value } : null;
}

async function waitForLurkReady(guildId: string): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < 6000) {
        if (GuildStore.getGuild(guildId) || LurkingStore.isLurking?.(guildId)) return true;
        await new Promise(resolve => setTimeout(resolve, 150));
    }
    return false;
}

async function lurkIntoServer(rawTarget: string): Promise<boolean> {
    const parsed = parseServerTarget(rawTarget);
    if (!parsed) {
        showToast({ text: t("Enter a valid server ID, invite link, or channel URL"), variant: "critical" });
        return false;
    }

    let guildId = parsed.id;
    if (!guildId && parsed.code) {
        try {
            const res = await InviteActions.resolveInvite(parsed.code, "GuildLurk");
            guildId = res?.invite?.guild?.id;
        } catch (err) {
            logger.warn("Invite lookup failed", err);
        }
    }

    if (!guildId) {
        showToast({ text: t("Could not resolve invite to a server ID"), variant: "critical" });
        return false;
    }

    if (GuildStore.getGuild(guildId) && !LurkingStore.isLurking?.(guildId)) {
        NavigationRouter.transitionToGuild(guildId);
        return true;
    }

    try {
        await GuildActions.joinGuild(guildId, { lurker: true });
        await waitForLurkReady(guildId);
        NavigationRouter.transitionToGuild(guildId);

        const prev = (await DataStore.get<string[]>(DATA_KEY)) ?? [];
        const next = [guildId, ...prev.filter(x => x !== guildId)].slice(0, 25);
        await DataStore.set(DATA_KEY, next);
        return true;
    } catch (err) {
        logger.warn("Lurk failed (server probably does not allow discovery previews)", err);
        showToast({ text: t("Server does not allow previewing without joining"), variant: "critical" });
        return false;
    }
}

function GuildLurkModal({ onClose }: { onClose: () => void; }) {
    const { t } = useT();
    const [input, setInput] = useState("");
    const [busy, setBusy] = useState(false);
    const [recentIds, setRecentIds] = useState<string[]>([]);

    useEffect(() => {
        void DataStore.get<string[]>(DATA_KEY).then(list => {
            if (Array.isArray(list)) setRecentIds(list);
        });
    }, []);

    async function handleOpen(target: string) {
        if (busy || !target.trim()) return;
        setBusy(true);
        const ok = await lurkIntoServer(target);
        setBusy(false);
        if (ok) onClose();
    }

    return (
        <Modal
            transitionState={1}
            onClose={onClose}
            title={t("Preview Server Without Joining")}
            subtitle={t("Uses Discord's lurker preview mode (works on Discoverable servers with previews enabled).")}
            actions={[
                {
                    text: t("Close"),
                    variant: "secondary",
                    onClick: onClose
                },
                {
                    text: busy ? t("Opening...") : t("Preview Server"),
                    variant: "primary",
                    disabled: !input.trim() || busy,
                    onClick: () => void handleOpen(input)
                }
            ]}
        >
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <TextInput
                    value={input}
                    onChange={setInput}
                    placeholder={t("Server ID, discord.gg/code, or channel link")}
                    autoFocus
                />
                {recentIds.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                        <Paragraph size="xs" color="text-muted">{t("Recently Previewed")}</Paragraph>
                        {recentIds.slice(0, 8).map(id => (
                            <div key={id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                                <Paragraph size="sm">{GuildStore.getGuild(id)?.name ?? id}</Paragraph>
                                <Button size="min" variant="secondary" disabled={busy} onClick={() => void handleOpen(id)}>
                                    {t("Open")}
                                </Button>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </Modal>
    );
}

function OpenLurkModalButton() {
    const { t } = useT();
    return (
        <Button onClick={() => openModal(props => <GuildLurkModal onClose={props.onClose} />)}>
            {t("Open Server Preview / Lurk Modal")}
        </Button>
    );
}

const settings = definePluginSettings({
    openModalButton: {
        type: OptionType.COMPONENT,
        component: () => <OpenLurkModalButton />
    }
});

export default definePlugin({
    name: "GuildLurk",
    description: "Preview discoverable servers without joining using Discord's lurker mode (/lurk or settings button). Ported from Venus-Patches (based on GuildLurk by fshin).",
    authors: [Devs.lupixele],
    tags: ["Servers", "Commands", "Utility"],
    searchTerms: ["lurk", "preview server", "guildlurk"],
    settings,

    commands: [
        {
            name: "lurk",
            description: "Preview a discoverable server by ID, invite link, or channel URL without joining",
            inputType: ApplicationCommandInputType.BUILT_IN,
            options: [
                {
                    name: "server",
                    description: "Server ID, invite link/code, or channel URL (omit to open modal)",
                    type: ApplicationCommandOptionType.STRING,
                    required: false
                }
            ],
            async execute(opts, ctx) {
                const target = findOption(opts, "server", "");
                if (!target.trim()) {
                    openModal(props => <GuildLurkModal onClose={props.onClose} />);
                    return;
                }
                const ok = await lurkIntoServer(target);
                if (!ok) {
                    sendBotMessage(ctx.channel.id, {
                        content: t("Failed to lurk that server (invalid ID/invite or server does not allow lurker previews).")
                    });
                }
            }
        }
    ]
});
