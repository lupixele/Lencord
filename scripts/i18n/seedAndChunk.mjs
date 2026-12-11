#!/usr/bin/env node
/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "fs";
import path from "path";

const ROOT = path.resolve(import.meta.dirname, "../..");
const CATALOG_PATH = path.join(ROOT, "src", "i18n", "catalog.en.json");
const TRANSLATIONS_DIR = path.join(ROOT, "src", "i18n", "translations");
const WORK_DIR = path.join(ROOT, ".i18n-work");
const VENUS_I18N_DIR = "C:/Users/lupixele/.gemini/antigravity/brain/88026443-21e0-441a-b2ec-01f781a9ee23/scratch/Venus-Patches/scripts/i18n_overrides";

const TARGET_LOCALES = [
    "id", "da", "de", "es-ES", "es-419", "fr", "hr", "it", "lt", "hu",
    "nl", "no", "pl", "pt-BR", "ro", "fi", "sv-SE", "vi", "tr", "cs",
    "el", "bg", "ru", "uk", "hi", "th", "zh-CN", "ja", "zh-TW", "ko", "ar"
];

const VENUS_CODE_MAP = {
    "es-ES": "es",
    "es-419": "es",
    "sv-SE": "sv",
};

const UK_RULES = [
    [/\bColor(s)?\b/g, (_, s = "") => `Colour${s}`],
    [/\bcolor(s)?\b/g, (_, s = "") => `colour${s}`],
    [/\bFavorite(s|d|ing)?\b/g, (_, s = "") => `Favourite${s}`],
    [/\bfavorite(s|d|ing)?\b/g, (_, s = "") => `favourite${s}`],
    [/\bUnfavorite\b/g, "Unfavourite"],
    [/\bunfavorite\b/g, "unfavourite"],
    [/\bBehavior(s)?\b/g, (_, s = "") => `Behaviour${s}`],
    [/\bbehavior(s)?\b/g, (_, s = "") => `behaviour${s}`],
    [/\bCustomize(s|d|ing)?\b/g, (_, s = "") => `Customise${s}`],
    [/\bcustomize(s|d|ing)?\b/g, (_, s = "") => `customise${s}`],
    [/\bCustomization\b/g, "Customisation"],
    [/\bcustomization\b/g, "customisation"],
    [/\bAuthorize(s|d|ing)?\b/g, (_, s = "") => `Authorise${s}`],
    [/\bauthorize(s|d|ing)?\b/g, (_, s = "") => `authorise${s}`],
    [/\bAuthorization\b/g, "Authorisation"],
    [/\bauthorization\b/g, "authorisation"],
    [/\bSynchronize(s|d|ing)?\b/g, (_, s = "") => `Synchronise${s}`],
    [/\bsynchronize(s|d|ing)?\b/g, (_, s = "") => `synchronise${s}`],
    [/\bMinimize(s|d|ing)?\b/g, (_, s = "") => `Minimise${s}`],
    [/\bminimize(s|d|ing)?\b/g, (_, s = "") => `minimise${s}`],
    [/\bMaximize(s|d|ing)?\b/g, (_, s = "") => `Maximise${s}`],
    [/\bmaximize(s|d|ing)?\b/g, (_, s = "") => `maximise${s}`],
    [/\bCenter(s|ed|ing)?\b/g, (_, s = "") => `Centre${s}`],
    [/\bcenter(s|ed|ing)?\b/g, (_, s = "") => `centre${s}`],
    [/\bGray\b/g, "Grey"],
    [/\bgray\b/g, "grey"],
    [/\bCanceled\b/g, "Cancelled"],
    [/\bcanceled\b/g, "cancelled"],
    [/\bCanceling\b/g, "Cancelling"],
    [/\bcanceling\b/g, "cancelling"],
    [/\bOrganization(s)?\b/g, (_, s = "") => `Organisation${s}`],
    [/\borganization(s)?\b/g, (_, s = "") => `organisation${s}`],
    [/\bRecognize(s|d|ing)?\b/g, (_, s = "") => `Recognise${s}`],
    [/\brecognize(s|d|ing)?\b/g, (_, s = "") => `recognise${s}`],
    [/\bNormalize(s|d|ing)?\b/g, (_, s = "") => `Normalise${s}`],
    [/\bnormalize(s|d|ing)?\b/g, (_, s = "") => `normalise${s}`],
    [/\bVisualizing\b/g, "Visualising"],
    [/\bvisualizing\b/g, "visualising"],
    [/\bCustomize\b/g, "Customise"],
    [/\bReauthorise\b/g, "Reauthorise"],
];

function toBritish(text) {
    // Avoid modifying URLs, placeholders {x}, or CSS class/token hints
    const protectedSpans = [];
    let masked = text.replace(/https?:\/\/\S+|\{[a-zA-Z0-9_]+\}/g, m => {
        const idx = protectedSpans.push(m) - 1;
        return `\u0000${idx}\u0000`;
    });

    for (const [re, rep] of UK_RULES) {
        masked = masked.replace(re, rep);
    }

    return masked.replace(/\u0000(\d+)\u0000/g, (_, idx) => protectedSpans[Number(idx)]);
}

const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
fs.mkdirSync(TRANSLATIONS_DIR, { recursive: true });
fs.mkdirSync(WORK_DIR, { recursive: true });

// Write compact en-GB diff override
const enGbDiff = {};
for (const [k, v] of Object.entries(catalog)) {
    const converted = toBritish(v);
    if (converted !== v) {
        enGbDiff[k] = converted;
    }
}
fs.writeFileSync(path.join(TRANSLATIONS_DIR, "en-GB.json"), JSON.stringify(enGbDiff, null, 2) + "\n", "utf8");

const CHUNK_SIZE = 380;
const keys = Object.entries(catalog);
const stats = [];

for (const locale of TARGET_LOCALES) {
    const venusCode = VENUS_CODE_MAP[locale] ?? locale;
    const venusPath = path.join(VENUS_I18N_DIR, `${venusCode}.json`);
    let venusData = {};
    if (fs.existsSync(venusPath)) {
        venusData = JSON.parse(fs.readFileSync(venusPath, "utf8"));
    }

    // Preserve any existing translated file too
    const existingPath = path.join(TRANSLATIONS_DIR, `${locale}.json`);
    const existingData = fs.existsSync(existingPath) ? JSON.parse(fs.readFileSync(existingPath, "utf8")) : {};

    const seeded = {};
    const remaining = [];

    for (const [key, val] of keys) {
        if (typeof existingData[key] === "string" && existingData[key].length > 0) {
            seeded[key] = existingData[key];
            continue;
        }
        const venusVal = venusData[val] ?? venusData[key];
        if (typeof venusVal === "string" && venusVal.length > 0 && !key.startsWith("@plugin/")) {
            seeded[key] = venusVal;
            continue;
        }
        remaining.push([key, val]);
    }

    const localeWork = path.join(WORK_DIR, locale);
    fs.mkdirSync(localeWork, { recursive: true });
    fs.writeFileSync(path.join(localeWork, "seeded.json"), JSON.stringify(seeded, null, 2) + "\n", "utf8");

    const chunks = [];
    for (let i = 0; i < remaining.length; i += CHUNK_SIZE) {
        const partObj = Object.fromEntries(remaining.slice(i, i + CHUNK_SIZE));
        const partNum = chunks.length + 1;
        const partFile = path.join(localeWork, `part${partNum}.en.json`);
        fs.writeFileSync(partFile, JSON.stringify(partObj, null, 2) + "\n", "utf8");
        chunks.push(partNum);
    }

    stats.push({ locale, seeded: Object.keys(seeded).length, remaining: remaining.length, parts: chunks.length });
}

console.log("en-GB diff entries:", Object.keys(enGbDiff).length);
console.log("Prepared locales:", stats.length, "sample:", stats.slice(0, 5));
