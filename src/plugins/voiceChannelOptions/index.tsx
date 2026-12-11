/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ApplicationCommandOptionType, findOption } from "@api/Commands";
import { NavContextMenuPatchCallback } from "@api/ContextMenu";
import { t, useT } from "@api/i18n";
import { definePluginSettings } from "@api/Settings";
import { Button } from "@components/Button";
import { Divider } from "@components/Divider";
import { Heading } from "@components/Heading";
import { Paragraph } from "@components/Paragraph";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { makeRange, OptionType } from "@utils/types";
import type { Channel } from "@vencord/discord-types";
import { findByPropsLazy } from "@webpack";
import {
    FluxDispatcher,
    MediaEngineStore,
    Menu,
    NotificationSettingsStore,
    React,
    RestAPI,
    RTCConnectionStore,
    Select,
    showToast,
    SoundboardStore,
    useStateFromStores,
} from "@webpack/common";

const logger = new Logger("VoiceChannelOptions");

const MediaEngineActions = findByPropsLazy("setOutputVolume");
const SelfVoiceActions = findByPropsLazy("toggleSelfMute");
const VoiceChannelActions = findByPropsLazy("selectVoiceChannel", "selectChannel");

const settings = definePluginSettings({
    applyVolumeOnJoin: {
        type: OptionType.BOOLEAN,
        description: "Automatically set master call output volume when joining a voice channel",
        default: false,
    },
    joinOutputVolume: {
        type: OptionType.SLIDER,
        description: "Master call output volume applied on voice join (%)",
        markers: makeRange(0, 100, 10),
        default: 50,
        stickToMarkers: false,
    },
    preferredOutputDeviceId: {
        type: OptionType.STRING,
        description: "Preferred audio output device ID on voice join (leave empty to keep current device)",
        default: "",
    },
    autoMuteOnJoin: {
        type: OptionType.BOOLEAN,
        description: "Automatically mute your microphone when entering a voice channel",
        default: false,
    },
    autoDeafenOnJoin: {
        type: OptionType.BOOLEAN,
        description: "Automatically deafen yourself when entering a voice channel",
        default: false,
    },
    goodbyeSoundId: {
        type: OptionType.STRING,
        description: "Soundboard sound ID used by Leave with Goodbye Sound and /goodbye",
        default: "",
    },
    goodbyeDelayMs: {
        type: OptionType.SLIDER,
        description: "Delay before disconnecting after playing the goodbye sound (ms)",
        markers: makeRange(0, 2500, 500),
        default: 1200,
        stickToMarkers: false,
    },
});

interface VoiceSelectFluxEvent {
    type: "VOICE_CHANNEL_SELECT";
    channelId: string | null;
}

let activeVoiceChannelId: string | null = null;
let isLeavingWithSound = false;

function getAllSoundboardSounds() {
    const map = SoundboardStore.getSounds?.();
    if (!map) return [];
    const list: ReturnType<typeof SoundboardStore.getSoundById>[] = [];
    for (const sounds of map.values()) {
        for (const sound of sounds) {
            list.push(sound);
        }
    }
    return list;
}

function toggleDiscordNotificationSound(soundKey: "user_join" | "user_leave") {
    const disabled = new Set(NotificationSettingsStore.getDisabledSounds?.() ?? []);
    if (disabled.has(soundKey)) {
        disabled.delete(soundKey);
    } else {
        disabled.add(soundKey);
    }

    FluxDispatcher.dispatch({
        type: "NOTIFICATIONS_SET_DISABLED_SOUNDS",
        sounds: Array.from(disabled),
    });
}

async function leaveWithGoodbyeSound(explicitQuery?: string) {
    if (isLeavingWithSound) return;

    const channelId = RTCConnectionStore.getChannelId();
    if (!channelId) {
        showToast({ text: t("You are not connected to a voice channel."), variant: "default" });
        return;
    }

    const sounds = getAllSoundboardSounds();
    const targetQuery = (explicitQuery || settings.store.goodbyeSoundId).trim().toLowerCase();
    const chosen = targetQuery
        ? sounds.find(s => s.soundId === explicitQuery?.trim() || s.name.toLowerCase() === targetQuery || s.name.toLowerCase().includes(targetQuery))
        : undefined;

    if (!chosen && targetQuery) {
        try {
            isLeavingWithSound = true;
            await RestAPI.post({
                url: `/channels/${channelId}/send-soundboard-sound`,
                body: { sound_id: targetQuery },
            });
            await new Promise(resolve => setTimeout(resolve, Math.max(0, settings.store.goodbyeDelayMs)));
        } catch (err) {
            logger.error("Failed playing goodbye soundboard sound", err);
            showToast({ text: t("Could not play goodbye sound; leaving anyway."), variant: "critical" });
        } finally {
            isLeavingWithSound = false;
        }
        VoiceChannelActions.selectVoiceChannel(null);
        return;
    }

    if (!chosen) {
        VoiceChannelActions.selectVoiceChannel(null);
        return;
    }

    try {
        isLeavingWithSound = true;
        await RestAPI.post({
            url: `/channels/${channelId}/send-soundboard-sound`,
            body: {
                sound_id: chosen.soundId,
                ...(chosen.guildId && chosen.guildId !== "0" ? { source_guild_id: chosen.guildId } : {}),
            },
        });
        await new Promise(resolve => setTimeout(resolve, Math.max(0, settings.store.goodbyeDelayMs)));
    } catch (err) {
        logger.error("Failed sending goodbye sound", err);
        showToast({ text: t("Failed to send goodbye sound; disconnecting anyway."), variant: "critical" });
    } finally {
        isLeavingWithSound = false;
        VoiceChannelActions.selectVoiceChannel(null);
    }
}

function VoiceOptionsControls() {
    const { t } = useT();
    const sounds = useStateFromStores([SoundboardStore], () => getAllSoundboardSounds());
    const disabledSounds = useStateFromStores([NotificationSettingsStore], () => NotificationSettingsStore.getDisabledSounds() ?? []);
    const outputDevices = useStateFromStores([MediaEngineStore], () => Object.values(MediaEngineStore.getOutputDevices?.() ?? {}));
    const currentChannelId = useStateFromStores([RTCConnectionStore], () => RTCConnectionStore.getChannelId());

    const joinDisabled = disabledSounds.includes("user_join");
    const leaveDisabled = disabledSounds.includes("user_leave");

    return (
        <div>
            <Divider style={{ margin: "12px 0" }} />
            <Heading tag="h5">{t("Quick Voice & Chime Controls")}</Heading>
            <Paragraph style={{ marginBottom: 10 }}>
                {t("Configure your goodbye Soundboard sound, preferred output device, and Discord voice join/leave chimes.")}
            </Paragraph>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
                <Button
                    size="small"
                    variant={joinDisabled ? "secondary" : "primary"}
                    onClick={() => toggleDiscordNotificationSound("user_join")}
                >
                    {joinDisabled ? t("Join Chime: Muted") : t("Join Chime: Enabled")}
                </Button>
                <Button
                    size="small"
                    variant={leaveDisabled ? "secondary" : "primary"}
                    onClick={() => toggleDiscordNotificationSound("user_leave")}
                >
                    {leaveDisabled ? t("Leave Chime: Muted") : t("Leave Chime: Enabled")}
                </Button>
                {currentChannelId && (
                    <Button
                        size="small"
                        variant="dangerPrimary"
                        onClick={() => void leaveWithGoodbyeSound()}
                    >
                        {t("Leave VC Now (With Goodbye Sound)")}
                    </Button>
                )}
            </div>

            {outputDevices.length > 0 && (
                <div style={{ marginBottom: 12 }}>
                    <Heading tag="h5" style={{ marginBottom: 6 }}>{t("Preferred Output Device on Join")}</Heading>
                    <Select
                        options={[
                            { label: t("Keep current Discord output device"), value: "" },
                            ...outputDevices.map(dev => ({ label: dev.name, value: dev.id })),
                        ]}
                        isSelected={val => val === settings.store.preferredOutputDeviceId}
                        select={val => { settings.store.preferredOutputDeviceId = val; }}
                        serialize={val => val}
                    />
                </div>
            )}

            {sounds.length > 0 && (
                <div>
                    <Heading tag="h5" style={{ marginBottom: 6 }}>{t("Goodbye Soundboard Sound")}</Heading>
                    <Select
                        options={[
                            { label: t("None (disconnect normally)"), value: "" },
                            ...sounds.map(sound => ({
                                label: `${sound.emojiName ? `${sound.emojiName} ` : ""}${sound.name}`,
                                value: sound.soundId,
                            })),
                        ]}
                        isSelected={val => val === settings.store.goodbyeSoundId}
                        select={val => { settings.store.goodbyeSoundId = val; }}
                        serialize={val => val}
                    />
                </div>
            )}
        </div>
    );
}

interface ChannelContextProps {
    channel?: Channel;
}

const patchChannelContext: NavContextMenuPatchCallback = (children, { channel }: ChannelContextProps) => {
    if (!channel || channel.id !== RTCConnectionStore.getChannelId()) return;

    children.push(
        <Menu.MenuItem
            id="lencord-goodbye-disconnect"
            label={t("Leave with Goodbye Sound")}
            color="danger"
            action={() => void leaveWithGoodbyeSound()}
        />
    );
};

export default definePlugin({
    name: "VoiceChannelOptions",
    authors: [Devs.lupixele, Devs.VenusPatches],
    description: "Automatically sets call volume, output device, and mic/deafen state on VC join, toggles chimes, and plays a goodbye sound on leave.",
    tags: ["Voice", "Customisation", "Commands"],
    settings,
    settingsAboutComponent: VoiceOptionsControls,

    contextMenus: {
        "channel-context": patchChannelContext,
    },

    commands: [
        {
            name: "goodbye",
            description: "Play a Soundboard goodbye sound in your current voice channel and disconnect",
            options: [
                {
                    name: "sound",
                    description: "Optional sound name or Soundboard ID (uses configured sound if omitted)",
                    type: ApplicationCommandOptionType.STRING,
                    required: false,
                },
            ],
            execute: opts => {
                const query = findOption<string>(opts, "sound");
                void leaveWithGoodbyeSound(query);
            },
        },
    ],

    start() {
        activeVoiceChannelId = RTCConnectionStore.getChannelId() ?? null;
    },

    stop() {
        activeVoiceChannelId = null;
        isLeavingWithSound = false;
    },

    flux: {
        VOICE_CHANNEL_SELECT(ev: VoiceSelectFluxEvent) {
            const nextId = ev.channelId ?? null;
            const joinedFresh = Boolean(nextId) && !activeVoiceChannelId;
            activeVoiceChannelId = nextId;

            if (!joinedFresh) return;

            setTimeout(() => {
                if (settings.store.applyVolumeOnJoin) {
                    const vol = Math.max(0, Math.min(100, settings.store.joinOutputVolume));
                    if (typeof MediaEngineActions?.setOutputVolume === "function") {
                        MediaEngineActions.setOutputVolume(vol);
                    } else {
                        FluxDispatcher.dispatch({ type: "AUDIO_SET_OUTPUT_VOLUME", volume: vol });
                    }
                }

                const preferredDevice = settings.store.preferredOutputDeviceId.trim();
                if (preferredDevice) {
                    FluxDispatcher.dispatch({ type: "AUDIO_SET_OUTPUT_DEVICE", id: preferredDevice });
                }

                if (settings.store.autoMuteOnJoin && !MediaEngineStore.isSelfMute()) {
                    if (typeof SelfVoiceActions?.toggleSelfMute === "function") {
                        SelfVoiceActions.toggleSelfMute();
                    } else {
                        FluxDispatcher.dispatch({ type: "AUDIO_TOGGLE_SELF_MUTE", context: "default" });
                    }
                }

                if (settings.store.autoDeafenOnJoin && !MediaEngineStore.isSelfDeaf()) {
                    if (typeof SelfVoiceActions?.toggleSelfDeaf === "function") {
                        SelfVoiceActions.toggleSelfDeaf();
                    } else {
                        FluxDispatcher.dispatch({ type: "AUDIO_TOGGLE_SELF_DEAF", context: "default" });
                    }
                }
            }, 50);
        },

        LOGOUT() {
            activeVoiceChannelId = null;
            isLeavingWithSound = false;
        },
    },
});
