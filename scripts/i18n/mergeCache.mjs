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
const WORK_DIR = path.join(ROOT, ".i18n-work");

const [locale, ...files] = process.argv.slice(2);

if (!locale || files.length === 0) {
    console.error("Usage: node scripts/i18n/mergeCache.mjs <locale> <batch.json...>");
    process.exit(1);
}

const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf8"));
const localeWork = path.join(WORK_DIR, locale);
const cachePath = path.join(localeWork, "cache.json");

fs.mkdirSync(localeWork, { recursive: true });
const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, "utf8")) : {};

let added = 0;
const unknownKeys = [];

for (const file of files) {
    const batch = JSON.parse(fs.readFileSync(path.resolve(file), "utf8"));
    for (const [key, value] of Object.entries(batch)) {
        if (!(key in catalog)) {
            unknownKeys.push(key);
            continue;
        }
        if (typeof value !== "string" || !value.trim()) continue;
        cache[key] = value;
        added++;
    }
}

fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2) + "\n", "utf8");

const done = Object.keys(cache).length;
console.log(`${locale}: merged ${added} strings, cache now ${done}/${Object.keys(catalog).length}`);

if (unknownKeys.length > 0) {
    console.warn(`${unknownKeys.length} keys are not in the catalog and were skipped:`);
    for (const key of unknownKeys.slice(0, 10)) console.warn(`  ${JSON.stringify(key)}`);
}
