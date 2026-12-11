/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { MessageObject } from "@api/MessageEvents";
import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType, SettingsDefinition } from "@utils/types";

import { COMMON_TRACKING_PARAMS, SITE_RULES, SiteRule } from "./sites";

const rawSettings: Record<string, any> = {
    stripTrackingParams: {
        type: OptionType.BOOLEAN,
        description: "Strip tracking query parameters from fixed links",
        default: true
    },
    rewriteOnEdit: {
        type: OptionType.BOOLEAN,
        description: "Also fix links when editing messages",
        default: true
    },
    viewStyle: {
        type: OptionType.SELECT,
        description: "Preferred embed view style (when supported by mirror)",
        options: [
            { label: "Default (full post)", value: "default", default: true },
            { label: "Gallery only", value: "gallery" },
            { label: "Text only", value: "text" },
            { label: "Direct media only", value: "media" }
        ]
    },
    translateLang: {
        type: OptionType.STRING,
        description: "Optional language code suffix/prefix for FxTwitter/vxTwitter/FxBluesky/phixiv (e.g. en, ja; blank to disable)",
        default: ""
    }
};

for (const site of SITE_RULES) {
    rawSettings[`enable_${site.id}`] = {
        type: OptionType.BOOLEAN,
        displayName: `Fix ${site.name} links`,
        description: `Fix ${site.name} links`,
        default: site.enabledByDefault
    };
    if (site.mirrors.length > 1) {
        rawSettings[`mirror_${site.id}`] = {
            type: OptionType.SELECT,
            displayName: `${site.name} mirror service`,
            description: `${site.name} mirror service`,
            options: site.mirrors.map((m, idx) => ({
                label: m.label,
                value: m.id,
                default: idx === 0
            }))
        };
    }
}

const settings = definePluginSettings(rawSettings as SettingsDefinition);

const URL_REGEX = /https?:\/\/[^\s<>()]+/gi;
const SKIP_SPAN_REGEX = /```[\s\S]*?```|`[^`\n]+`|<https?:\/\/[^>]+>|\|\|[\s\S]*?\|\|/g;

function normalizeHost(hostname: string): string {
    return hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
}

function matchSite(hostname: string): { site: SiteRule; matchedKey: string; } | null {
    const cleanHost = normalizeHost(hostname);
    for (const site of SITE_RULES) {
        if (!settings.store[`enable_${site.id}`]) continue;

        for (const h of site.hosts) {
            if (cleanHost === h) {
                return { site, matchedKey: h };
            }
            if (site.allowSubdomains && cleanHost.endsWith("." + h)) {
                return { site, matchedKey: "*." + h };
            }
        }
    }
    return null;
}

function rewriteSingleUrl(rawUrl: string): string {
    // Preserve trailing punctuation commonly attached in chat prose.
    let suffix = "";
    let candidate = rawUrl;
    while (/[.,!?;:'")\]}]+$/.test(candidate)) {
        const last = candidate.slice(-1);
        if (last === ")" && (candidate.match(/\(/g)?.length ?? 0) >= (candidate.match(/\)/g)?.length ?? 0)) {
            break;
        }
        suffix = last + suffix;
        candidate = candidate.slice(0, -1);
    }

    let parsed: URL;
    try {
        parsed = new URL(candidate);
    } catch {
        return rawUrl;
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return rawUrl;

    const match = matchSite(parsed.hostname);
    if (!match) return rawUrl;

    const { site, matchedKey } = match;
    const pathAndQuery = parsed.pathname + parsed.search;
    const pathPattern = site.pathPattern instanceof RegExp
        ? site.pathPattern
        : site.pathPattern[matchedKey];

    if (!pathPattern || !pathPattern.test(pathAndQuery)) return rawUrl;

    if (settings.store.stripTrackingParams) {
        for (const param of Array.from(parsed.searchParams.keys())) {
            if (COMMON_TRACKING_PARAMS.test(param) || site.trackingParams?.test(param)) {
                parsed.searchParams.delete(param);
            }
        }
    }

    const chosenId = settings.store[`mirror_${site.id}`] as string | undefined;
    const mirror = site.mirrors.find(m => m.id === chosenId) ?? site.mirrors[0];
    if (!mirror) return rawUrl;

    if (mirror.template) {
        return mirror.template
            .replace("{url}", encodeURIComponent(parsed.toString()))
            .replace("{host}", parsed.hostname)
            .replace("{path}", parsed.pathname + parsed.search) + suffix;
    }

    const hostMap = mirror.hosts;
    if (!hostMap) return rawUrl;

    let targetHost = hostMap[matchedKey];
    if (!targetHost) return rawUrl;

    if (matchedKey.startsWith("*.") && targetHost.startsWith("*.")) {
        const baseDomain = matchedKey.slice(2);
        const targetBase = targetHost.slice(2);
        const sub = normalizeHost(parsed.hostname).slice(0, -baseDomain.length);
        targetHost = sub + targetBase;
    }

    const style = settings.store.viewStyle as "default" | "gallery" | "text" | "media";
    if (style !== "default" && mirror.styles?.[style] && !targetHost.includes("/")) {
        targetHost = mirror.styles[style] + targetHost;
    }

    const lang = String(settings.store.translateLang ?? "").trim().toLowerCase();
    if (lang && /^[a-z]{2}(?:-[a-z]{2})?$/.test(lang) && mirror.langFormat && mirror.langPathPattern?.test(parsed.pathname)) {
        if (mirror.langFormat === "path_suffix" && !parsed.pathname.endsWith(`/${lang}`)) {
            parsed.pathname = `${parsed.pathname.replace(/\/$/, "")}/${lang}`;
        } else if (mirror.langFormat === "path_prefix" && !parsed.pathname.startsWith(`/${lang}/`)) {
            parsed.pathname = `/${lang}${parsed.pathname}`;
        }
    }

    if (targetHost.includes("/")) {
        const slashIdx = targetHost.indexOf("/");
        const hostOnly = targetHost.slice(0, slashIdx);
        const prefixPath = targetHost.slice(slashIdx);
        parsed.hostname = hostOnly;
        parsed.pathname = prefixPath + parsed.pathname;
    } else {
        parsed.hostname = targetHost;
    }

    parsed.protocol = "https:";
    return parsed.toString() + suffix;
}

function rewriteSegment(text: string): string {
    return text.replace(URL_REGEX, match => rewriteSingleUrl(match));
}

function rewriteMessageLinks(content: string): string {
    if (!content || !content.includes("://")) return content;

    let result = "";
    let lastIndex = 0;
    for (const m of content.matchAll(SKIP_SPAN_REGEX)) {
        const idx = m.index ?? 0;
        if (idx > lastIndex) {
            result += rewriteSegment(content.slice(lastIndex, idx));
        }
        result += m[0];
        lastIndex = idx + m[0].length;
    }
    if (lastIndex < content.length) {
        result += rewriteSegment(content.slice(lastIndex));
    }
    return result;
}

function processMessage(msg: MessageObject) {
    if (!msg?.content) return;
    const updated = rewriteMessageLinks(msg.content);
    if (updated !== msg.content) {
        msg.content = updated;
    }
}

export default definePlugin({
    name: "FixLinkPreviews",
    description: "Fixes broken link previews for X/Twitter, Instagram, TikTok, Reddit, Bluesky, Pixiv, and more while stripping tracking parameters. Ported from Venus-Patches.",
    authors: [Devs.lupixele],
    tags: ["Chat", "Privacy", "Media"],
    searchTerms: ["FixEmbed", "fxtwitter", "vxtwitter", "tnktok", "rxddit", "embeds"],
    settings,

    onBeforeMessageSend(_, msg) {
        processMessage(msg);
    },

    onBeforeMessageEdit(_cid, _mid, msg) {
        if (settings.store.rewriteOnEdit) {
            processMessage(msg);
        }
    }
});
