/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./rtl.css";

import { LOCALE_PACKS } from "@api/i18n/packs/generated";
import { Settings, SettingsStore, useSettings } from "@api/Settings";
import { Logger } from "@utils/Logger";
import { wordsFromCamel, wordsToTitle } from "@utils/text";
import { onceReady } from "@webpack";
import { FluxDispatcher, LocaleStore, useEffect, useState } from "@webpack/common";

import { DISCORD_LOCALE_INFO, DISCORD_LOCALES, DiscordLocale, DiscordLocaleMeta, isRtlLocale, isShippedLocale, normalizeDiscordLocale } from "./locales";

export * from "./locales";

const logger = new Logger("i18n");

type TranslationPack = Record<string, string>;

const loadedPacks = new Map<DiscordLocale, TranslationPack>();
const loadingPromises = new Map<DiscordLocale, Promise<void>>();
const listeners = new Set<() => void>();

let hooksInitialized = false;

function notifyListeners() {
    for (const listener of listeners) {
        try {
            listener();
        } catch {
            // ignore unmounted subscriber error
        }
    }
}

export function getDetectedDiscordLocale(): DiscordLocale {
    try {
        if (LocaleStore?.locale) {
            return normalizeDiscordLocale(LocaleStore.locale);
        }
    } catch {
        // LocaleStore not yet ready
    }

    if (typeof navigator !== "undefined" && navigator.language) {
        return normalizeDiscordLocale(navigator.language);
    }

    return "en-US";
}

// Only shipped locales have a pack. Other locales use the English catalog.
export function getActiveLocale(): DiscordLocale {
    const configured = Settings.language;
    const locale = !configured || configured === "auto"
        ? getDetectedDiscordLocale()
        : normalizeDiscordLocale(configured);
    return isShippedLocale(locale) ? locale : "en-US";
}

export function getEffectiveLocaleInfo(): DiscordLocaleMeta {
    return DISCORD_LOCALE_INFO[getActiveLocale()];
}

async function decodeBase64DeflatePack(base64: string): Promise<TranslationPack> {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }

    if (typeof DecompressionStream !== "undefined") {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
        const text = await new Response(stream).text();
        return JSON.parse(text) as TranslationPack;
    }

    throw new Error("DecompressionStream is unavailable in this environment");
}

export function ensureLocaleLoaded(locale: DiscordLocale = getActiveLocale()): Promise<void> {
    if (locale === "en-US" || loadedPacks.has(locale)) {
        return Promise.resolve();
    }

    const existing = loadingPromises.get(locale);
    if (existing) return existing;

    const encoded = LOCALE_PACKS[locale];
    if (!encoded) {
        loadedPacks.set(locale, {});
        return Promise.resolve();
    }

    const task = decodeBase64DeflatePack(encoded)
        .then(pack => {
            loadedPacks.set(locale, pack);
            loadingPromises.delete(locale);
            notifyListeners();
        })
        .catch(err => {
            logger.warn(`Failed loading locale pack for ${locale}:`, err);
            loadedPacks.set(locale, {});
            loadingPromises.delete(locale);
        });

    loadingPromises.set(locale, task);
    return task;
}

export function initI18n(): void {
    if (hooksInitialized) return;
    hooksInitialized = true;

    SettingsStore.addChangeListener("language", () => {
        void ensureLocaleLoaded(getActiveLocale());
        notifyListeners();
    });

    try {
        FluxDispatcher.subscribe("USER_SETTINGS_LOCALE_OVERRIDE", () => {
            void ensureLocaleLoaded(getActiveLocale());
            notifyListeners();
        });
    } catch {
        // FluxDispatcher not initialized yet
    }

    void onceReady.then(() => {
        try {
            LocaleStore?.addChangeListener?.(() => {
                if (!Settings.language || Settings.language === "auto") {
                    void ensureLocaleLoaded(getActiveLocale());
                    notifyListeners();
                }
            });
        } catch {
            // ignore
        }

        void ensureLocaleLoaded(getActiveLocale());
    });

    void ensureLocaleLoaded(getActiveLocale());
}

function interpolate(text: string, vars?: Record<string, string | number>): string {
    if (!vars) return text;
    return text.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, key: string) =>
        key in vars ? String(vars[key]) : `{${key}}`
    );
}

function lookupRaw(key: string, locale: DiscordLocale = getActiveLocale()): string | undefined {
    if (locale === "en-US") return undefined;

    if (!loadedPacks.has(locale)) {
        void ensureLocaleLoaded(locale);
        return undefined;
    }

    const val = loadedPacks.get(locale)?.[key];
    return typeof val === "string" && val.length > 0 ? val : undefined;
}

export function t(key: string, vars?: Record<string, string | number>): string {
    initI18n();
    const locale = getActiveLocale();
    const translated = lookupRaw(key, locale) ?? key;
    return interpolate(translated, vars);
}

export function tPluginTitle(pluginName: string): string {
    initI18n();
    const locale = getActiveLocale();
    if (locale === "en-US" || locale === "en-GB") return pluginName;

    const translated = lookupRaw(`@plugin/${pluginName}`, locale);
    return translated ?? wordsToTitle(wordsFromCamel(pluginName));
}

export function tTag(tag: string): string {
    initI18n();
    const locale = getActiveLocale();
    if (locale === "en-US") return tag;

    return lookupRaw(`@tag/${tag}`, locale) ?? tag;
}

export function tSettingTitle(settingId: string, displayName?: string): string {
    const baseTitle = displayName ?? wordsToTitle(wordsFromCamel(settingId));
    return t(baseTitle);
}

export function getAllLocaleOptions(): Array<{ label: string; value: string; }> {
    const detected = getDetectedDiscordLocale();
    const detectedInfo = DISCORD_LOCALE_INFO[detected];

    return [
        {
            label: t("Same as Discord ({language})", { language: detectedInfo.nativeName }),
            value: "auto",
        },
        ...DISCORD_LOCALES.filter(isShippedLocale).map(code => {
            const info = DISCORD_LOCALE_INFO[code];
            const label = info.nativeName === info.englishName
                ? info.nativeName
                : `${info.nativeName} — ${info.englishName}`;
            return { label, value: code };
        }),
    ];
}

export function onLocaleChange(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function useLocale(): DiscordLocale {
    initI18n();
    useSettings(["language"]);
    const [, setVersion] = useState(0);

    useEffect(() => {
        const listener = () => setVersion(v => v + 1);
        listeners.add(listener);
        void ensureLocaleLoaded(getActiveLocale());
        return () => void listeners.delete(listener);
    }, []);

    return getActiveLocale();
}

export function useT() {
    const locale = useLocale();
    return {
        locale,
        isRtl: isRtlLocale(locale),
        t,
        tPluginTitle,
        tTag,
        tSettingTitle,
    };
}
