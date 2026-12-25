/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { OptionType, PluginNative } from "@utils/types";
import { Activity } from "@vencord/discord-types";
import { ActivityType } from "@vencord/discord-types/enums";
import { ApplicationAssetUtils, FluxDispatcher } from "@webpack/common";

import type { IncomingActivity } from "./native";

const Native = VencordNative.pluginHelpers.PreMiDBridge as PluginNative<typeof import("./native")>;
const logger = new Logger("PreMiDBridge");

const SOCKET_ID = "premid-bridge";
const FALLBACK_APP_ID = "1027700191558320188";
const POLL_INTERVAL_MS = 1000;
const TRACKING_PARAMS = new Set([
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
    "fbclid", "gclid", "si", "feature", "ref", "ref_src",
]);

const settings = definePluginSettings({
    port: {
        type: OptionType.NUMBER,
        default: 3020,
        description: "Localhost port (127.0.0.1) for the browser extension to send Rich Presence payloads to",
        restartNeeded: true,
    },
    authToken: {
        type: OptionType.STRING,
        default: "",
        description: "Optional shared secret token (must match X-Lencord-Token in the browser extension)",
        restartNeeded: true,
    },
    showButtons: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show Rich Presence buttons sent by the browser extension",
    },
});

let pollTimer: number | null = null;
let lastSeq = -1;

function cleanImageUrl(raw: string | undefined): string | undefined {
    if (!raw || typeof raw !== "string") return undefined;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("data:")) return undefined;
    if (!/^https?:\/\//i.test(trimmed)) return trimmed.length < 256 ? trimmed : undefined;

    try {
        const parsed = new URL(trimmed);
        // Canonical short thumbnail for YouTube
        if (parsed.hostname.includes("ytimg.com") || parsed.hostname.includes("youtube.com")) {
            const match = parsed.pathname.match(/\/vi(?:_webp)?\/([a-zA-Z0-9_-]{11})\//);
            if (match) return `https://i.ytimg.com/vi/${match[1]}/hqdefault.jpg`;
        }
        for (const key of Array.from(parsed.searchParams.keys())) {
            if (TRACKING_PARAMS.has(key.toLowerCase())) {
                parsed.searchParams.delete(key);
            }
        }
        const cleaned = parsed.toString();
        return cleaned.length < 256 ? cleaned : undefined;
    } catch {
        return undefined;
    }
}

async function resolveAsset(appId: string, rawKey: string | undefined): Promise<string | undefined> {
    const key = cleanImageUrl(rawKey);
    if (!key) return undefined;
    try {
        const [asset] = await ApplicationAssetUtils.fetchAssetIds(appId, [key]);
        return asset;
    } catch {
        return undefined;
    }
}

async function dispatchActivity(incoming: IncomingActivity | null) {
    if (!incoming) {
        FluxDispatcher.dispatch({
            type: "LOCAL_ACTIVITY_UPDATE",
            activity: null,
            socketId: SOCKET_ID,
        });
        return;
    }

    const appId = typeof incoming.clientId === "string" && /^\d{17,20}$/.test(incoming.clientId)
        ? incoming.clientId
        : FALLBACK_APP_ID;

    const [largeImage, smallImage] = await Promise.all([
        resolveAsset(appId, incoming.largeImageKey),
        resolveAsset(appId, incoming.smallImageKey),
    ]);

    const assets: Record<string, string> = {};
    if (largeImage) {
        assets.large_image = largeImage;
        if (incoming.largeImageText) assets.large_text = incoming.largeImageText.slice(0, 128);
    }
    if (smallImage) {
        assets.small_image = smallImage;
        if (incoming.smallImageText) assets.small_text = incoming.smallImageText.slice(0, 128);
    }

    const buttons = settings.store.showButtons && Array.isArray(incoming.buttons)
        ? incoming.buttons
            .filter(b => b && typeof b.label === "string" && typeof b.url === "string" && /^https?:\/\//i.test(b.url))
            .slice(0, 2)
        : [];

    const activity: Activity = {
        application_id: appId,
        name: (incoming.name || "Browser").slice(0, 128),
        type: typeof incoming.type === "number" ? incoming.type : ActivityType.WATCHING,
        details: incoming.details?.slice(0, 128) || undefined,
        state: incoming.state?.slice(0, 128) || undefined,
        url: incoming.url && /^https?:\/\//i.test(incoming.url) ? incoming.url : undefined,
        timestamps: (incoming.startTimestamp || incoming.endTimestamp)
            ? {
                start: incoming.startTimestamp,
                end: incoming.endTimestamp,
            }
            : undefined,
        assets: Object.keys(assets).length > 0 ? assets : undefined,
        buttons: buttons.length > 0 ? buttons.map(b => b.label.slice(0, 32)) : undefined,
        metadata: buttons.length > 0 ? { button_urls: buttons.map(b => b.url) } : undefined,
    } as Activity;

    FluxDispatcher.dispatch({
        type: "LOCAL_ACTIVITY_UPDATE",
        activity,
        socketId: SOCKET_ID,
    });
}

async function poll() {
    try {
        const res = await Native.pollActivity(lastSeq);
        if (!res) return;
        lastSeq = res.seq;
        await dispatchActivity(res.activity);
    } catch (err) {
        logger.error("Failed to poll PreMiD bridge activity", err);
    }
}

export default definePlugin({
    name: "PreMiDBridge",
    description: "Localhost bridge (127.0.0.1) that receives Rich Presence updates from the browser extension without any extra app or login",
    tags: ["Activity", "Utility"],
    authors: [Devs.lupixele],
    settings,

    async start() {
        lastSeq = -1;
        const result = await Native.startServer(settings.store.port, settings.store.authToken);
        if (!result.ok) {
            logger.error(`Failed to start localhost bridge on port ${settings.store.port}: ${result.error}`);
            return;
        }
        pollTimer = window.setInterval(poll, POLL_INTERVAL_MS);
    },

    async stop() {
        if (pollTimer !== null) {
            clearInterval(pollTimer);
            pollTimer = null;
        }
        lastSeq = -1;
        await dispatchActivity(null).catch(() => null);
        await Native.stopServer().catch(() => null);
    },
});
