/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { Heading } from "@components/Heading";
import { Link } from "@components/Link";
import { Margins } from "@components/margins";
import { Paragraph } from "@components/Paragraph";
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
const WEB_PRESENCE_CLIENT_ID = "1366752683628957767";
const POLL_INTERVAL_MS = 1000;
const TRACKING_PARAMS = new Set([
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
    "fbclid", "gclid", "si", "feature", "ref", "ref_src",
]);

const assetCache = new Map<string, string | null>();

const settings = definePluginSettings({
    port: {
        type: OptionType.NUMBER,
        default: 3000,
        description: "Localhost port (127.0.0.1) — default 3000 matches the Web Presence browser extension",
        restartNeeded: true,
    },
    authToken: {
        type: OptionType.STRING,
        default: "",
        description: "Optional shared secret token (X-Lencord-Token); leave empty for the stock Web Presence extension",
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

function normalizeTimestamp(ts: number | undefined): number | undefined {
    if (typeof ts !== "number" || !Number.isFinite(ts) || ts <= 0) return undefined;
    // Convert Unix seconds (PreMiD / Web Presence) to milliseconds (Discord)
    return ts < 1e12 ? Math.floor(ts * 1000) : Math.floor(ts);
}

function cleanImageUrl(raw: string | undefined): string | undefined {
    if (!raw || typeof raw !== "string") return undefined;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("data:")) return undefined;
    if (!/^https?:\/\//i.test(trimmed)) return trimmed.length < 256 ? trimmed : undefined;

    try {
        const parsed = new URL(trimmed);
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

const SITE_LOGOS: Record<string, string> = {
    "youtube.com": "https://cdn.rcd.gg/PreMiD/websites/Y/YouTube/assets/logo.png",
    "youtu.be": "https://cdn.rcd.gg/PreMiD/websites/Y/YouTube/assets/logo.png",
    "github.com": "https://cdn.rcd.gg/PreMiD/websites/G/GitHub/assets/logo.png",
    "twitch.tv": "https://cdn.rcd.gg/PreMiD/websites/T/Twitch/assets/logo.png",
    "netflix.com": "https://cdn.rcd.gg/PreMiD/websites/N/Netflix/assets/logo.png",
    "crunchyroll.com": "https://cdn.rcd.gg/PreMiD/websites/C/Crunchyroll/assets/logo.png",
    "spotify.com": "https://cdn.rcd.gg/PreMiD/websites/S/Spotify/assets/logo.png",
    "reddit.com": "https://cdn.rcd.gg/PreMiD/websites/R/Reddit/assets/logo.png",
    "anilist.co": "https://cdn.rcd.gg/PreMiD/websites/A/AniList/assets/logo.png",
};

function getHostnameFromActivity(incoming: IncomingActivity): string | undefined {
    const candidates = [
        incoming.url,
        incoming.detailsUrl,
        incoming.largeImageUrl,
        incoming.buttons?.[0]?.url,
    ];
    for (const raw of candidates) {
        if (!raw) continue;
        try {
            return new URL(raw).hostname.replace(/^www\./, "").toLowerCase();
        } catch {
            // Skip invalid URL
        }
    }
    if (incoming.name && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(incoming.name.trim())) {
        return incoming.name.trim().replace(/^www\./i, "").toLowerCase();
    }
    return undefined;
}

function getFallbackSiteIcon(incoming: IncomingActivity): string | undefined {
    const host = getHostnameFromActivity(incoming);
    if (!host) return undefined;
    for (const [domain, logo] of Object.entries(SITE_LOGOS)) {
        if (host === domain || host.endsWith("." + domain)) return logo;
    }
    return `https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`;
}

async function resolveAsset(appId: string, rawKey: string | undefined): Promise<string | undefined> {
    const key = cleanImageUrl(rawKey);
    if (!key) return undefined;

    // Rewrite redirecting Google S2 favicon URLs to direct-200 DuckDuckGo ip3 icons
    let finalKey = key;
    try {
        const parsed = new URL(key);
        if (parsed.hostname === "www.google.com" && parsed.pathname === "/s2/favicons") {
            const domain = parsed.searchParams.get("domain");
            if (domain) {
                finalKey = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`;
            }
        }
    } catch {
        // Non-URL asset key (e.g. "key-default")
    }

    const cacheKey = `${appId}:${finalKey}`;
    if (assetCache.has(cacheKey)) {
        return assetCache.get(cacheKey) ?? undefined;
    }

    try {
        const [asset] = await ApplicationAssetUtils.fetchAssetIds(appId, [finalKey]);
        if (assetCache.size > 200) assetCache.clear();
        assetCache.set(cacheKey, asset ?? null);
        return asset;
    } catch (err) {
        logger.warn(`Failed to resolve asset "${finalKey}" for app ${appId}`, err);
        assetCache.set(cacheKey, null);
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
        : WEB_PRESENCE_CLIENT_ID;

    const fallbackIcon = getFallbackSiteIcon(incoming);
    const primaryKey = incoming.largeImageKey && incoming.largeImageKey !== "key-default"
        ? incoming.largeImageKey
        : fallbackIcon;

    let [largeImage, smallImage] = await Promise.all([
        resolveAsset(appId, primaryKey),
        resolveAsset(appId, incoming.smallImageKey),
    ]);

    // If the site's cover image failed to resolve, fall back to the main site icon
    if (!largeImage && fallbackIcon && primaryKey !== fallbackIcon) {
        largeImage = await resolveAsset(appId, fallbackIcon);
    }

    const assets: Record<string, string> = {};
    if (largeImage) {
        assets.large_image = largeImage;
        if (incoming.largeImageText) assets.large_text = incoming.largeImageText.slice(0, 128);
        if (incoming.largeImageUrl && /^https?:\/\//i.test(incoming.largeImageUrl)) assets.large_url = incoming.largeImageUrl;
    }
    if (smallImage) {
        assets.small_image = smallImage;
        if (incoming.smallImageText) assets.small_text = incoming.smallImageText.slice(0, 128);
        if (incoming.smallImageUrl && /^https?:\/\//i.test(incoming.smallImageUrl)) assets.small_url = incoming.smallImageUrl;
    }

    const buttons = settings.store.showButtons && Array.isArray(incoming.buttons)
        ? incoming.buttons
            .filter(b => b && typeof b.label === "string" && typeof b.url === "string" && /^https?:\/\//i.test(b.url))
            .slice(0, 2)
        : [];

    const start = normalizeTimestamp(incoming.startTimestamp);
    const end = normalizeTimestamp(incoming.endTimestamp);

    const activity: Record<string, any> = {
        application_id: appId,
        name: (incoming.name || "Web Presence").slice(0, 128),
        type: typeof incoming.type === "number" ? incoming.type : ActivityType.WATCHING,
        flags: 1 << 0,
        details: incoming.details?.slice(0, 128) || undefined,
        details_url: incoming.detailsUrl && /^https?:\/\//i.test(incoming.detailsUrl) ? incoming.detailsUrl : undefined,
        state: incoming.state?.slice(0, 128) || undefined,
        url: incoming.url && /^https?:\/\//i.test(incoming.url) ? incoming.url : undefined,
        status_display_type: typeof incoming.statusDisplayType === "number" ? incoming.statusDisplayType : undefined,
        timestamps: (start || end) ? { start, end } : undefined,
        assets: Object.keys(assets).length > 0 ? assets : undefined,
        buttons: buttons.length > 0 ? buttons.map(b => b.label.slice(0, 32)) : undefined,
        metadata: buttons.length > 0 ? { button_urls: buttons.map(b => b.url) } : undefined,
    };

    for (const k in activity) {
        if (k === "type" || k === "flags" || k === "status_display_type") continue;
        if (activity[k] === undefined || activity[k] === null || (Array.isArray(activity[k]) && activity[k].length === 0)) {
            delete activity[k];
        }
    }

    FluxDispatcher.dispatch({
        type: "LOCAL_ACTIVITY_UPDATE",
        activity: activity as Activity,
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
        logger.error("Failed to poll PreMiD/Web Presence bridge activity", err);
    }
}

export default definePlugin({
    name: "PreMiDBridge",
    description: "Built-in localhost bridge for the open-source Web Presence extension (and custom bridges) — full per-site options, cover art, and Activity Library with no extra app or login",
    tags: ["Activity", "Utility"],
    authors: [Devs.lupixele],
    settings,

    settingsAboutComponent: () => (
        <>
            <Heading className={Margins.bottom8}>Use with Web Presence (no desktop app needed)</Heading>
            <Paragraph>
                Install the open-source <Link href="https://github.com/KanashiiDev/web-presence">Web Presence</Link> browser extension
                (Chrome Web Store or Firefox Add-ons) and install sites from its Activity Library — it has full per-site settings,
                cover art, favicons, buttons, custom CSS selectors for any random site, and a userscript engine.
            </Paragraph>
            <Paragraph className={Margins.top8}>
                Keep this plugin enabled on port <strong>3000</strong> with <strong>Auth Token</strong> empty so Web Presence connects straight to Lencord with no extra desktop app or login.
            </Paragraph>
        </>
    ),

    async start() {
        lastSeq = -1;
        assetCache.clear();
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
        assetCache.clear();
        await dispatchActivity(null).catch(() => null);
        await Native.stopServer().catch(() => null);
    },
});
