/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

function getOpenFences(text: string): string[] {
    const fences: string[] = [];
    const lines = text.split("\n");
    for (const line of lines) {
        const trimmed = line.trimStart();
        if (trimmed.startsWith("```")) {
            if (fences.length > 0 && trimmed === "```") {
                fences.pop();
            } else if (fences.length === 0) {
                fences.push(trimmed);
            } else {
                fences.pop();
            }
        }
    }
    return fences;
}

function hasUnclosedSpoiler(text: string): boolean {
    let count = 0;
    let i = 0;
    while (i < text.length - 1) {
        if (text[i] === "\\" && i + 1 < text.length) {
            i += 2;
            continue;
        }
        if (text[i] === "|" && text[i + 1] === "|") {
            count++;
            i += 2;
            continue;
        }
        i++;
    }
    return count % 2 === 1;
}

export function splitMessageContent(content: string, maxLength: number): string[] {
    if (content.length <= maxLength) return [content];

    const safeLimit = Math.max(100, maxLength);
    const chunks: string[] = [];
    let remaining = content;

    while (remaining.length > safeLimit) {
        // Leave headroom so closing/reopening markdown wrappers stays under safeLimit.
        const sliceEnd = Math.max(50, safeLimit - 32);
        const window = remaining.slice(0, sliceEnd);

        let splitIdx = window.lastIndexOf("\n\n");
        if (splitIdx < sliceEnd * 0.4) splitIdx = window.lastIndexOf("\n");
        if (splitIdx < sliceEnd * 0.4) splitIdx = window.lastIndexOf(" ");
        if (splitIdx <= 0) splitIdx = sliceEnd;

        let part = remaining.slice(0, splitIdx).trimEnd();
        let rest = remaining.slice(splitIdx).trimStart();

        // Fallback if trimming whitespace left an empty part.
        if (!part) {
            part = remaining.slice(0, sliceEnd);
            rest = remaining.slice(sliceEnd);
        }

        const openFences = getOpenFences(part);
        const unclosedSpoiler = hasUnclosedSpoiler(part);

        let reopenPrefix = "";
        if (unclosedSpoiler) {
            part += "||";
            reopenPrefix += "||";
        }
        if (openFences.length > 0) {
            part += "\n```";
            reopenPrefix = `${openFences[0]}\n${reopenPrefix}`;
        }

        chunks.push(part);
        remaining = reopenPrefix + rest;
    }

    if (remaining.length > 0) {
        chunks.push(remaining);
    }

    return chunks;
}
