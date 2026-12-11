/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { ChatBarButton, ChatBarButtonFactory } from "@api/ChatButtons";
import { t, useT } from "@api/i18n";
import { definePluginSettings } from "@api/Settings";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import definePlugin, { IconComponent, OptionType } from "@utils/types";
import type { CloudUpload } from "@vencord/discord-types";
import { PremiumType } from "@vencord/discord-types/enums";
import { ChannelStore, DraftType, GuildStore, React, showToast, UploadHandler, UserStore } from "@webpack/common";

const logger = new Logger("CompressUploads");

const MIB = 1024 * 1024;
const SAFETY_MARGIN_BYTES = 256 * 1024;
const QUALITY_STEPS = [0.9, 0.8, 0.68, 0.56, 0.44, 0.34];
const RESIZE_STEPS = [1, 0.8, 0.64, 0.5];

const settings = definePluginSettings({
    autoCompressOnSend: {
        type: OptionType.BOOLEAN,
        description: "Automatically compress oversized images right before upload",
        default: true,
    },
    showChatButton: {
        type: OptionType.BOOLEAN,
        description: "Show a Compress & Upload button in the chat bar (bypasses Discord's pre-upload size limit)",
        default: true,
    },
    targetSizeMb: {
        type: OptionType.NUMBER,
        description: "Target max file size in MB (0 = auto-detect from your Nitro tier and server boost level)",
        default: 0,
    },
    maxDimension: {
        type: OptionType.SELECT,
        description: "Maximum image width or height when compressing",
        options: [
            { label: "Keep original up to 4096px", value: 4096 },
            { label: "2560px (Balanced)", value: 2560, default: true },
            { label: "1920px (1080p)", value: 1920 },
            { label: "1600px (Compact)", value: 1600 },
            { label: "1280px (Small)", value: 1280 },
        ],
    },
    outputFormat: {
        type: OptionType.SELECT,
        description: "Output image format after compression",
        options: [
            { label: "WebP (Best size & keeps transparency)", value: "image/webp", default: true },
            { label: "JPEG (Smaller for photos, drops transparency)", value: "image/jpeg" },
        ],
    },
    compressAllImages: {
        type: OptionType.BOOLEAN,
        description: "Compress all selected/uploaded images even when they are already under the size limit",
        default: false,
    },
});

function getTargetMaxBytes(channelId?: string): number {
    if (settings.store.targetSizeMb > 0) {
        return Math.max(256 * 1024, Math.floor(settings.store.targetSizeMb * MIB));
    }

    const user = UserStore.getCurrentUser();
    const channel = channelId ? ChannelStore.getChannel(channelId) : undefined;
    const guild = channel?.guild_id ? GuildStore.getGuild(channel.guild_id) : undefined;

    if (user?.premiumType === PremiumType.TIER_2) {
        return 500 * MIB - SAFETY_MARGIN_BYTES;
    }

    if ((guild?.premiumTier ?? 0) >= 3) {
        return 100 * MIB - SAFETY_MARGIN_BYTES;
    }

    if (
        user?.premiumType === PremiumType.TIER_1 ||
        user?.premiumType === PremiumType.TIER_0 ||
        (guild?.premiumTier ?? 0) === 2
    ) {
        return 50 * MIB - SAFETY_MARGIN_BYTES;
    }

    return 10 * MIB - SAFETY_MARGIN_BYTES;
}

function replaceExtension(fileName: string, mimeType: string): string {
    const ext = mimeType === "image/jpeg" ? "jpg" : "webp";
    const stripped = fileName.replace(/\.[^.]+$/, "");
    return `${stripped || "compressed"}.${ext}`;
}

async function loadImageSource(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup(): void; }> {
    if (typeof createImageBitmap === "function") {
        const bitmap = await createImageBitmap(file);
        return {
            source: bitmap,
            width: bitmap.width,
            height: bitmap.height,
            cleanup: () => bitmap.close(),
        };
    }

    const objectUrl = URL.createObjectURL(file);
    try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
            const el = new Image();
            el.onload = () => resolve(el);
            el.onerror = () => reject(new Error("Failed to decode image"));
            el.src = objectUrl;
        });
        return {
            source: img,
            width: img.naturalWidth || img.width,
            height: img.naturalHeight || img.height,
            cleanup: () => URL.revokeObjectURL(objectUrl),
        };
    } catch (err) {
        URL.revokeObjectURL(objectUrl);
        throw err;
    }
}

function encodeCanvas(canvas: HTMLCanvasElement, mimeType: string, quality: number): Promise<Blob | null> {
    return new Promise(resolve => canvas.toBlob(blob => resolve(blob), mimeType, quality));
}

async function compressImageFile(file: File, targetBytes: number): Promise<File | null> {
    if (file.type === "image/gif") return null;

    const { source, width, height, cleanup } = await loadImageSource(file);
    try {
        if (!width || !height) return null;

        const maxDim = Number(settings.store.maxDimension) || 2560;
        const mimeType = String(settings.store.outputFormat || "image/webp");
        const initialScale = Math.min(1, maxDim / Math.max(width, height));

        let bestBlob: Blob | null = null;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;

        for (const scaleFactor of RESIZE_STEPS) {
            const scaledW = Math.max(1, Math.round(width * initialScale * scaleFactor));
            const scaledH = Math.max(1, Math.round(height * initialScale * scaleFactor));
            canvas.width = scaledW;
            canvas.height = scaledH;

            if (mimeType === "image/jpeg") {
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, scaledW, scaledH);
            } else {
                ctx.clearRect(0, 0, scaledW, scaledH);
            }

            ctx.drawImage(source, 0, 0, scaledW, scaledH);

            for (const quality of QUALITY_STEPS) {
                const blob = await encodeCanvas(canvas, mimeType, quality);
                if (!blob) continue;

                if (!bestBlob || blob.size < bestBlob.size) {
                    bestBlob = blob;
                }

                if (blob.size <= targetBytes && blob.size < file.size) {
                    return new File([blob], replaceExtension(file.name, mimeType), {
                        type: mimeType,
                        lastModified: file.lastModified,
                    });
                }
            }
        }

        if (bestBlob && bestBlob.size < file.size) {
            return new File([bestBlob], replaceExtension(file.name, mimeType), {
                type: mimeType,
                lastModified: file.lastModified,
            });
        }

        return null;
    } finally {
        cleanup();
    }
}

function isCompressibleImage(file: File): boolean {
    if (file.type === "image/gif") return false;
    if (file.type.startsWith("image/")) return true;
    return /\.(png|jpe?g|webp|bmp|avif)$/i.test(file.name);
}

function pickAndCompressFiles(channelId: string) {
    const channel = ChannelStore.getChannel(channelId);
    if (!channel) return;

    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/bmp,image/avif";
    input.multiple = true;

    input.onchange = async () => {
        const picked = Array.from(input.files ?? []);
        if (!picked.length) return;

        const targetBytes = getTargetMaxBytes(channelId);
        const output: File[] = [];
        let compressedCount = 0;

        for (const file of picked) {
            if (!isCompressibleImage(file) || (!settings.store.compressAllImages && file.size <= targetBytes)) {
                output.push(file);
                continue;
            }

            try {
                const compressed = await compressImageFile(file, targetBytes);
                if (compressed) {
                    output.push(compressed);
                    compressedCount++;
                } else {
                    output.push(file);
                }
            } catch (err) {
                logger.error("Failed compressing image", err);
                output.push(file);
            }
        }

        UploadHandler.promptToUpload(output, channel, DraftType.ChannelMessage);
        if (compressedCount > 0) {
            showToast({ text: t("Compressed {count} image(s) for upload.", { count: compressedCount }), variant: "success" });
        }
    };

    input.click();
}

const CompressIcon: IconComponent = ({ width = 20, height = 20, className }) => (
    <svg width={width} height={height} viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
        <path d="M5 3a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.414a2 2 0 0 0-.586-1.414l-3.414-3.414A2 2 0 0 0 15.586 3H5Zm7 14-4-4h3V9h2v4h3l-4 4Z" />
    </svg>
);

const CompressChatButton: ChatBarButtonFactory = ({ channel, isMainChat }) => {
    const { t } = useT();
    if (!settings.store.showChatButton || !isMainChat) return null;

    return (
        <ChatBarButton
            tooltip={t("Compress & Upload Image")}
            onClick={() => pickAndCompressFiles(channel.id)}
        >
            <CompressIcon />
        </ChatBarButton>
    );
};

export default definePlugin({
    name: "CompressUploads",
    authors: [Devs.lupixele, Devs.VenusPatches],
    description: "Automatically downscales and recompresses oversized images before upload, plus adds a pre-upload compressor button.",
    tags: ["Media", "Utility"],
    settings,

    patches: [
        {
            find: "async uploadFiles(",
            replacement: {
                match: /async uploadFiles\((\i)\){/,
                replace: "$&$1=await $self.processUploads($1);"
            }
        }
    ],

    chatBarButton: {
        icon: CompressIcon,
        render: CompressChatButton,
    },

    async processUploads(uploads: CloudUpload[] | unknown) {
        if (!settings.store.autoCompressOnSend || !Array.isArray(uploads)) {
            return uploads;
        }

        let compressedCount = 0;

        for (const upload of uploads) {
            const file = upload?.item?.file;
            if (!(file instanceof File) || !isCompressibleImage(file)) continue;
            if ("waveform" in upload && Boolean((upload as Record<string, unknown>).waveform)) continue;

            const targetBytes = getTargetMaxBytes(upload.channelId);
            if (!settings.store.compressAllImages && file.size <= targetBytes) continue;

            try {
                const compressed = await compressImageFile(file, targetBytes);
                if (!compressed) continue;

                upload.item.file = compressed;
                upload.currentSize = compressed.size;
                upload.filename = compressed.name;
                upload.mimeType = compressed.type;
                compressedCount++;
            } catch (err) {
                logger.error("Failed compressing queued upload", err);
            }
        }

        if (compressedCount > 0) {
            showToast({ text: t("Compressed {count} image(s) before upload.", { count: compressedCount }), variant: "success" });
        }

        return uploads;
    },
});
