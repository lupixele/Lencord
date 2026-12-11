#!/usr/bin/env node
/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import fs from "fs";
import path from "path";
import zlib from "zlib";

const ROOT = path.resolve(import.meta.dirname, "../..");
const CATALOG_PATH = path.join(ROOT, "src", "i18n", "catalog.en.json");
const TRANSLATIONS_DIR = path.join(ROOT, "src", "i18n", "translations");
const WORK_DIR = path.join(ROOT, ".i18n-work");
const OUTPUT_TS = path.join(ROOT, "src", "api", "i18n", "packs", "generated.ts");

// Only these locales get a pack in the shipped build. English is the catalog, so it needs no pack.
const SHIPPED_LOCALES = ["ja"];

const NON_BASE_LOCALES = [
    "en-GB", "id", "da", "de", "es-ES", "es-419", "fr", "hr", "it", "lt", "hu",
    "nl", "no", "pl", "pt-BR", "ro", "fi", "sv-SE", "vi", "tr", "cs",
    "el", "bg", "ru", "uk", "hi", "th", "zh-CN", "ja", "zh-TW", "ko", "ar"
];

function getPlaceholders(str) {
    return [...str.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map(m => m[1]).sort();
}

const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
const catalogKeys = Object.keys(catalog);

// Merge work chunks if present into src/i18n/translations/<locale>.json
for (const locale of NON_BASE_LOCALES) {
    if (locale === "en-GB") continue;
    const localeWork = path.join(WORK_DIR, locale);
    if (!fs.existsSync(localeWork)) continue;

    const merged = {};
    const seededPath = path.join(localeWork, "seeded.json");
    if (fs.existsSync(seededPath)) {
        Object.assign(merged, JSON.parse(fs.readFileSync(seededPath, "utf8")));
    }

    // Cache keeps partial translation progress, so it must survive into the final file
    const cachePath = path.join(localeWork, "cache.json");
    if (fs.existsSync(cachePath)) {
        Object.assign(merged, JSON.parse(fs.readFileSync(cachePath, "utf8")));
    }

    const partFiles = fs.readdirSync(localeWork)
        .filter(f => /^part\d+\.out\.json$/.test(f))
        .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));

    for (const pf of partFiles) {
        Object.assign(merged, JSON.parse(fs.readFileSync(path.join(localeWork, pf), "utf8")));
    }

    if (Object.keys(merged).length > 0) {
        const ordered = {};
        for (const k of catalogKeys) {
            if (typeof merged[k] === "string" && merged[k].length > 0) {
                ordered[k] = merged[k];
            }
        }
        fs.mkdirSync(TRANSLATIONS_DIR, { recursive: true });
        fs.writeFileSync(path.join(TRANSLATIONS_DIR, `${locale}.json`), JSON.stringify(ordered, null, 4) + "\n", "utf8");
    }
}

const packs = {};
const report = [];

for (const locale of NON_BASE_LOCALES) {
    if (!SHIPPED_LOCALES.includes(locale)) continue;

    const filePath = path.join(TRANSLATIONS_DIR, `${locale}.json`);
    if (!fs.existsSync(filePath)) {
        console.warn(`Skipping ${locale}: no translations yet`);
        continue;
    }

    const pack = JSON.parse(fs.readFileSync(filePath, "utf8"));
    let missingCount = 0;
    let placeholderFixed = 0;

    if (locale !== "en-GB") {
        for (const key of catalogKeys) {
            const val = pack[key];
            if (typeof val !== "string" || !val.trim()) {
                missingCount++;
            } else {
                const expectedPh = getPlaceholders(catalog[key]);
                const gotPh = getPlaceholders(val);
                if (expectedPh.join(",") !== gotPh.join(",")) {
                    // Fallback to English if placeholder variables were broken
                    pack[key] = catalog[key];
                    placeholderFixed++;
                }
            }
        }
    }

    // Incomplete locales are skipped; t() falls back to English for missing keys
    if (missingCount > 0) {
        console.warn(`Skipping ${locale}: ${missingCount} of ${catalogKeys.length} keys untranslated`);
        continue;
    }

    const jsonBytes = Buffer.from(JSON.stringify(pack), "utf8");
    const deflated = zlib.deflateRawSync(jsonBytes, { level: 9 });
    packs[locale] = deflated.toString("base64");
    report.push({
        locale,
        keys: Object.keys(pack).length,
        rawKB: Number((jsonBytes.length / 1024).toFixed(1)),
        gzKB: Number((deflated.length / 1024).toFixed(1)),
        placeholderFixed,
    });
}

const lines = [
    "/*",
    " * Vencord, a Discord client mod",
    " * Copyright (c) 2026 Vendicated and contributors",
    " * SPDX-License-Identifier: GPL-3.0-or-later",
    " */",
    "",
    "export const LOCALE_PACKS: Record<string, string> = {",
    ...SHIPPED_LOCALES.filter(locale => packs[locale]).map(locale => `    ${JSON.stringify(locale)}: ${JSON.stringify(packs[locale])},`),
    "};",
    "",
];

fs.mkdirSync(path.dirname(OUTPUT_TS), { recursive: true });
fs.writeFileSync(OUTPUT_TS, lines.join("\n"), "utf8");

const totalB64KB = Object.values(packs).reduce((acc, s) => acc + s.length, 0) / 1024;
console.log(`Built ${Object.keys(packs).length} locale packs (${totalB64KB.toFixed(1)} KB Base64 total) -> ${path.relative(ROOT, OUTPUT_TS)}`);
console.table(report);
