/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export const DISCORD_LOCALES = [
    "en-US",
    "en-GB",
    "id",
    "da",
    "de",
    "es-ES",
    "es-419",
    "fr",
    "hr",
    "it",
    "lt",
    "hu",
    "nl",
    "no",
    "pl",
    "pt-BR",
    "ro",
    "fi",
    "sv-SE",
    "vi",
    "tr",
    "cs",
    "el",
    "bg",
    "ru",
    "uk",
    "hi",
    "th",
    "zh-CN",
    "ja",
    "zh-TW",
    "ko",
    "ar"
] as const;

export type DiscordLocale = typeof DISCORD_LOCALES[number];
export type LencordLanguageSetting = "auto" | DiscordLocale;

// Locales that have a translation pack in this build. English is the catalog itself.
export const SHIPPED_LOCALES: readonly DiscordLocale[] = ["en-US", "ja"];

export interface DiscordLocaleMeta {
    code: DiscordLocale;
    nativeName: string;
    englishName: string;
    rtl?: boolean;
}

export const DISCORD_LOCALE_INFO: Record<DiscordLocale, DiscordLocaleMeta> = {
    "en-US": { code: "en-US", nativeName: "English, US", englishName: "English (United States)" },
    "en-GB": { code: "en-GB", nativeName: "English, UK", englishName: "English (United Kingdom)" },
    "id": { code: "id", nativeName: "Bahasa Indonesia", englishName: "Indonesian" },
    "da": { code: "da", nativeName: "Dansk", englishName: "Danish" },
    "de": { code: "de", nativeName: "Deutsch", englishName: "German" },
    "es-ES": { code: "es-ES", nativeName: "Español", englishName: "Spanish (Spain)" },
    "es-419": { code: "es-419", nativeName: "Español, LATAM", englishName: "Spanish (Latin America)" },
    "fr": { code: "fr", nativeName: "Français", englishName: "French" },
    "hr": { code: "hr", nativeName: "Hrvatski", englishName: "Croatian" },
    "it": { code: "it", nativeName: "Italiano", englishName: "Italian" },
    "lt": { code: "lt", nativeName: "Lietuviškai", englishName: "Lithuanian" },
    "hu": { code: "hu", nativeName: "Magyar", englishName: "Hungarian" },
    "nl": { code: "nl", nativeName: "Nederlands", englishName: "Dutch" },
    "no": { code: "no", nativeName: "Norsk", englishName: "Norwegian" },
    "pl": { code: "pl", nativeName: "Polski", englishName: "Polish" },
    "pt-BR": { code: "pt-BR", nativeName: "Português do Brasil", englishName: "Portuguese (Brazil)" },
    "ro": { code: "ro", nativeName: "Română", englishName: "Romanian" },
    "fi": { code: "fi", nativeName: "Suomi", englishName: "Finnish" },
    "sv-SE": { code: "sv-SE", nativeName: "Svenska", englishName: "Swedish" },
    "vi": { code: "vi", nativeName: "Tiếng Việt", englishName: "Vietnamese" },
    "tr": { code: "tr", nativeName: "Türkçe", englishName: "Turkish" },
    "cs": { code: "cs", nativeName: "Čeština", englishName: "Czech" },
    "el": { code: "el", nativeName: "Ελληνικά", englishName: "Greek" },
    "bg": { code: "bg", nativeName: "Български", englishName: "Bulgarian" },
    "ru": { code: "ru", nativeName: "Русский", englishName: "Russian" },
    "uk": { code: "uk", nativeName: "Українська", englishName: "Ukrainian" },
    "hi": { code: "hi", nativeName: "हिन्दी", englishName: "Hindi" },
    "th": { code: "th", nativeName: "ไทย", englishName: "Thai" },
    "zh-CN": { code: "zh-CN", nativeName: "中文", englishName: "Chinese (Simplified)" },
    "ja": { code: "ja", nativeName: "日本語", englishName: "Japanese" },
    "zh-TW": { code: "zh-TW", nativeName: "繁體中文", englishName: "Chinese (Traditional)" },
    "ko": { code: "ko", nativeName: "한국어", englishName: "Korean" },
    "ar": { code: "ar", nativeName: "العربية", englishName: "Arabic", rtl: true },
};

const EXACT_LOCALE_MAP = new Map<string, DiscordLocale>(
    DISCORD_LOCALES.map(code => [code.toLowerCase(), code])
);

const LATAM_SPANISH_REGIONS = new Set([
    "419", "AR", "BO", "CL", "CO", "CR", "CU", "DO", "EC", "SV",
    "GT", "HN", "MX", "NI", "PA", "PY", "PE", "PR", "UY", "VE"
]);

export function normalizeDiscordLocale(raw?: string | null): DiscordLocale {
    if (!raw || typeof raw !== "string") return "en-US";

    const normalized = raw.trim().replace(/_/g, "-");
    const exact = EXACT_LOCALE_MAP.get(normalized.toLowerCase());
    if (exact) return exact;

    const parts = normalized.split("-").filter(Boolean);
    const base = (parts[0] ?? "").toLowerCase();
    const rest = parts.slice(1).map(p => p.toUpperCase());

    if (base === "zh") {
        if (rest.some(p => p === "TW" || p === "HK" || p === "MO" || p === "HANT")) {
            return "zh-TW";
        }
        return "zh-CN";
    }

    if (base === "es") {
        if (rest.some(p => LATAM_SPANISH_REGIONS.has(p))) {
            return "es-419";
        }
        return "es-ES";
    }

    if (base === "pt") return "pt-BR";
    if (base === "nb" || base === "nn" || base === "no") return "no";
    if (base === "sv") return "sv-SE";

    if (base === "en") {
        if (rest.some(p => p === "GB" || p === "AU" || p === "NZ" || p === "IE")) {
            return "en-GB";
        }
        return "en-US";
    }

    const baseExact = EXACT_LOCALE_MAP.get(base);
    if (baseExact) return baseExact;

    return "en-US";
}

export function isShippedLocale(locale: DiscordLocale): boolean {
    return SHIPPED_LOCALES.includes(locale);
}

export function isRtlLocale(locale: DiscordLocale): boolean {
    return DISCORD_LOCALE_INFO[locale]?.rtl === true;
}
