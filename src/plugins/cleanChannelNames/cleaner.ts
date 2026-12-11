/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

const CLEAN_LETTERLIKE: Record<number, string> = {
    0x210e: "h", 0x212c: "B", 0x2130: "E", 0x2131: "F", 0x210b: "H", 0x2110: "I",
    0x2112: "L", 0x2133: "M", 0x211b: "R", 0x212f: "e", 0x210a: "g", 0x2134: "o",
    0x212d: "C", 0x210c: "H", 0x2111: "I", 0x211c: "R", 0x2128: "Z", 0x2102: "C",
    0x210d: "H", 0x2115: "N", 0x2119: "P", 0x211a: "Q", 0x211d: "R", 0x2124: "Z"
};

const CLEAN_SMALL_CAPS = "\u1d00\u0299\u1d04\u1d05\u1d07\ua730\u0262\u029c\u026a\u1d0a\u1d0b\u029f\u1d0d\u0274\u1d0f\u1d18\u01eb\u0280\ua731\u1d1b\u1d1c\u1d20\u1d21x\u028f\u1d22";
const CLEAN_EMOJI_BMP = new Set([
    0x231a, 0x231b, 0x2328, 0x23cf, 0x23e9, 0x23ea, 0x23eb, 0x23ec, 0x23ed, 0x23ee, 0x23ef,
    0x23f0, 0x23f1, 0x23f2, 0x23f3, 0x23f8, 0x23f9, 0x23fa, 0x2600, 0x2601, 0x2602, 0x2603,
    0x2604, 0x260e, 0x2611, 0x2614, 0x2615, 0x2618, 0x261d, 0x2620, 0x2622, 0x2623, 0x2626,
    0x262a, 0x262e, 0x262f, 0x2638, 0x2639, 0x263a, 0x2668, 0x267b, 0x267e, 0x267f, 0x2692,
    0x2693, 0x2694, 0x2695, 0x2696, 0x2697, 0x2699, 0x269b, 0x269c, 0x26a0, 0x26a1, 0x26a7,
    0x26aa, 0x26ab, 0x26b0, 0x26b1, 0x26bd, 0x26be, 0x26c4, 0x26c5, 0x26c8, 0x26ce, 0x26cf,
    0x26d1, 0x26d3, 0x26d4, 0x26e9, 0x26ea, 0x26f0, 0x26f1, 0x26f2, 0x26f3, 0x26f4, 0x26f5,
    0x26f7, 0x26f8, 0x26f9, 0x26fa, 0x26fd, 0x2702, 0x2705, 0x2708, 0x2709, 0x270a, 0x270b,
    0x270c, 0x270d, 0x270f, 0x2712, 0x2714, 0x2716, 0x271d, 0x2721, 0x2728, 0x2733, 0x2734,
    0x2744, 0x2747, 0x274c, 0x274e, 0x2753, 0x2754, 0x2755, 0x2757, 0x2763, 0x2764, 0x2795,
    0x2796, 0x2797, 0x27a1, 0x27b0, 0x27bf, 0x2b05, 0x2b06, 0x2b07, 0x2b1b, 0x2b1c, 0x2b50,
    0x2b55, 0x3030, 0x303d, 0x3297, 0x3299
]);
const CLEAN_EDGE = /^[\s\-_.:;,|~/\\·•・]+|[\s\-_.:;,|~/\\·•・]+$/g;

export interface CleanChannelOptions {
    stripEmoji: boolean;
    stripSymbols: boolean;
    plainFonts: boolean;
    replaceDashes: boolean;
}

function cleanPlainLetter(cp: number): string | null {
    if (cp >= 0x1d400 && cp <= 0x1d6a3) {
        const i = (cp - 0x1d400) % 52;
        return String.fromCharCode(i < 26 ? 65 + i : 71 + i);
    }
    if (cp >= 0x1d7ce && cp <= 0x1d7ff) return String.fromCharCode(48 + ((cp - 0x1d7ce) % 10));
    if ((cp >= 0xff10 && cp <= 0xff19) || (cp >= 0xff21 && cp <= 0xff3a) || (cp >= 0xff41 && cp <= 0xff5a)) {
        return String.fromCharCode(cp - 0xfee0);
    }
    if (cp >= 0x24b6 && cp <= 0x24cf) return String.fromCharCode(65 + cp - 0x24b6);
    if (cp >= 0x24d0 && cp <= 0x24e9) return String.fromCharCode(97 + cp - 0x24d0);
    if (cp >= 0x249c && cp <= 0x24b5) return String.fromCharCode(97 + cp - 0x249c);
    if (cp >= 0x2460 && cp <= 0x2468) return String.fromCharCode(49 + cp - 0x2460);
    if (cp >= 0x2776 && cp <= 0x277e) return String.fromCharCode(49 + cp - 0x2776);
    if (cp >= 0x1f130 && cp <= 0x1f149) return String.fromCharCode(65 + cp - 0x1f130);
    if (cp >= 0x1f150 && cp <= 0x1f169) return String.fromCharCode(65 + cp - 0x1f150);
    if (cp >= 0x1f170 && cp <= 0x1f189) return String.fromCharCode(65 + cp - 0x1f170);
    if (CLEAN_LETTERLIKE[cp]) return CLEAN_LETTERLIKE[cp];
    if (cp > 0x298 && cp < 0xa732) {
        const idx = CLEAN_SMALL_CAPS.indexOf(String.fromCharCode(cp));
        if (idx >= 0 && cp !== 120) return String.fromCharCode(97 + idx);
    }
    return null;
}

function isEmojiCodePoint(cp: number, next: number): boolean {
    if (cp >= 0x1f000 && cp <= 0x1faff) return !(cp >= 0x1f130 && cp <= 0x1f189 && next !== 0xfe0f);
    if ((cp >= 0x1f1e6 && cp <= 0x1f1ff) || (cp >= 0xe0020 && cp <= 0xe007f)) return true;
    return CLEAN_EMOJI_BMP.has(cp) || (next === 0xfe0f && cp > 0xff);
}

function isSymbolCodePoint(cp: number): boolean {
    if (cp < 0x80) return cp === 0x7c || cp === 0x7e || cp === 0x5e || cp === 0x60 || cp === 0x3c || cp === 0x3e || cp === 0x3d || cp === 0x5c || cp === 0x2a;
    if (cp <= 0xbf) return cp >= 0xa1 && cp !== 0xaa && cp !== 0xb5 && cp !== 0xba && cp !== 0xbf && cp !== 0xa3 && cp !== 0xa5 && cp !== 0xa2;
    if (cp >= 0x2b0 && cp <= 0x2ff) return true;
    if (cp >= 0x2010 && cp <= 0x206f) return !(cp >= 0x2018 && cp <= 0x201f) && cp !== 0x2026;
    if (cp >= 0x2070 && cp <= 0x209f) return true;
    if ((cp >= 0x2190 && cp <= 0x245f) || (cp >= 0x24ea && cp <= 0x2775) || (cp >= 0x2780 && cp <= 0x2bff)) return true;
    if ((cp >= 0x2e00 && cp <= 0x2e7f) || (cp >= 0xa490 && cp <= 0xa4cf) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff61 && cp <= 0xff65)) return true;
    if ((cp >= 0x3008 && cp <= 0x3011) || (cp >= 0x3014 && cp <= 0x301f) || cp === 0x30fb || cp === 0x3030 || cp === 0x303d) return true;
    return cp === 0xff5c || cp === 0xff5e || cp === 0xff0a || cp === 0xff1c || cp === 0xff1e || cp === 0xff1d;
}

export function formatCleanChannelName(rawName: string, isSlugChannel: boolean, opts: CleanChannelOptions): string {
    if (!rawName) return rawName;

    let result = rawName;
    if (opts.stripEmoji || opts.stripSymbols || opts.plainFonts) {
        const out: string[] = [];
        let changed = false;
        let gap = false;
        let dropMarks = false;
        let kept = 0;

        const push = (text: string) => {
            if (gap && out.length) out.push(" ");
            gap = false;
            out.push(text);
            kept++;
        };

        const chars = Array.from(rawName);
        for (let i = 0; i < chars.length; i++) {
            const ch = chars[i];
            const cp = ch.codePointAt(0) ?? 0;
            const next = i + 1 < chars.length ? (chars[i + 1].codePointAt(0) ?? 0) : 0;

            if (cp === 0x200b || cp === 0x200c || cp === 0x200e || cp === 0x200f || cp === 0x2060 || cp === 0xfeff) {
                changed = true;
                continue;
            }
            if (cp === 0x200d || cp === 0xfe0f || cp === 0xfe0e || (cp >= 0x1f3fb && cp <= 0x1f3ff) || (cp >= 0x300 && cp <= 0x36f)) {
                if (dropMarks) {
                    changed = true;
                    continue;
                }
                if (cp >= 0x300 && out.length) {
                    out[out.length - 1] += ch;
                    continue;
                }
                changed = true;
                continue;
            }
            if (cp === 0x20e3) {
                if (opts.stripEmoji) {
                    if (!dropMarks && kept && out.length) {
                        out.pop();
                        kept--;
                    }
                    changed = true;
                    gap = true;
                } else if (out.length) {
                    out[out.length - 1] += ch;
                }
                continue;
            }
            dropMarks = false;

            if (cp === 0x20 || cp === 0x3000 || (cp >= 0x2000 && cp <= 0x200a) || cp === 0xa0) {
                if (cp !== 0x20) changed = true;
                gap = true;
                continue;
            }
            if (isSlugChannel && cp === 0x2d) {
                gap = true;
                continue;
            }

            const plain = opts.plainFonts ? cleanPlainLetter(cp) : null;
            if (plain) {
                push(plain);
                changed = true;
                continue;
            }

            if ((opts.stripEmoji && isEmojiCodePoint(cp, next)) || (opts.stripSymbols && isSymbolCodePoint(cp))) {
                changed = true;
                gap = true;
                dropMarks = true;
                continue;
            }

            push(ch);
        }

        if (changed) {
            let cleaned = out.join("").replace(CLEAN_EDGE, "");
            if (isSlugChannel) {
                cleaned = cleaned.replace(/ /g, "-").replace(/-{2,}/g, "-").toLowerCase();
            }
            if (/[0-9A-Za-z\u00c0-\uffff]/.test(cleaned)) {
                result = cleaned;
            }
        }
    }

    if (isSlugChannel && opts.replaceDashes && result.includes("-")) {
        result = result.replace(/-/g, " ");
    }

    return result;
}
