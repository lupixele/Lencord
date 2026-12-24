/*
 * Vencord, a Discord client mod
 * Copyright (c) 2026 Vendicated and contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { definePluginSettings } from "@api/Settings";
import ErrorBoundary from "@components/ErrorBoundary";
import { Devs } from "@utils/constants";
import definePlugin, { OptionType } from "@utils/types";
import { useEffect, useState } from "@webpack/common";
import { RefObject } from "react";

const settings = definePluginSettings({
    showDecimals: {
        type: OptionType.BOOLEAN,
        default: false,
        description: "Show one decimal place (e.g. 59.9 fps) instead of a rounded integer",
    },
    showWhenPaused: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Keep showing the last measured FPS while paused",
    },
    showInVideoEmbeds: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Also show FPS inside chat video embed hover controls",
    },
});

type MediaRef = RefObject<HTMLMediaElement> | undefined;

type VideoWithFrameCallback = HTMLVideoElement;

function formatFps(fps: number): string {
    return settings.store.showDecimals ? `${fps.toFixed(1)} fps` : `${Math.round(fps)} fps`;
}

function startFpsSampler(video: VideoWithFrameCallback, onFps: (fps: number) => void): () => void {
    let cancelled = false;
    let vfcHandle: number | null = null;
    let rafHandle: number | null = null;
    let lastTime = 0;
    let lastFrames = 0;

    const resetCounters = () => {
        lastTime = 0;
        lastFrames = 0;
    };

    const updateFps = (now: number, frames: number) => {
        if (lastTime > 0) {
            const elapsed = now - lastTime;
            if (elapsed >= 500) {
                const deltaFrames = frames - lastFrames;
                if (deltaFrames >= 0) {
                    onFps((deltaFrames * 1000) / elapsed);
                }
                lastTime = now;
                lastFrames = frames;
            }
        } else {
            lastTime = now;
            lastFrames = frames;
        }
    };

    const stopLoop = () => {
        if (vfcHandle !== null && video.cancelVideoFrameCallback) {
            video.cancelVideoFrameCallback(vfcHandle);
            vfcHandle = null;
        }
        if (rafHandle !== null) {
            cancelAnimationFrame(rafHandle);
            rafHandle = null;
        }
    };

    const startLoop = () => {
        stopLoop();
        resetCounters();

        if (typeof video.requestVideoFrameCallback === "function") {
            const onFrame = (now: number, metadata: VideoFrameCallbackMetadata) => {
                if (cancelled || video.paused || video.ended) return;
                updateFps(now, metadata.presentedFrames);
                vfcHandle = video.requestVideoFrameCallback!(onFrame);
            };
            vfcHandle = video.requestVideoFrameCallback(onFrame);
            return;
        }

        if (typeof video.getVideoPlaybackQuality === "function") {
            const onRaf = (now: number) => {
                if (cancelled || video.paused || video.ended) return;
                updateFps(now, video.getVideoPlaybackQuality().totalVideoFrames);
                rafHandle = requestAnimationFrame(onRaf);
            };
            rafHandle = requestAnimationFrame(onRaf);
        }
    };

    const onPlay = () => startLoop();
    const onPause = () => stopLoop();

    if (!video.paused && !video.ended) {
        startLoop();
    }

    video.addEventListener("play", onPlay);
    video.addEventListener("playing", onPlay);
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onPause);

    return () => {
        cancelled = true;
        stopLoop();
        video.removeEventListener("play", onPlay);
        video.removeEventListener("playing", onPlay);
        video.removeEventListener("pause", onPause);
        video.removeEventListener("ended", onPause);
    };
}

// Track active stream header injection so it lives inside Discord's hover overlay
let activeVideo: VideoWithFrameCallback | null = null;
let stopActiveSampler: (() => void) | null = null;
let activeBadge: HTMLSpanElement | null = null;
let lastStreamFps: number | null = null;
let observer: MutationObserver | null = null;
let pendingSync = false;

function scheduleSync() {
    if (pendingSync) return;
    pendingSync = true;
    requestAnimationFrame(() => {
        pendingSync = false;
        syncStreamHeader();
    });
}

function findLargestActiveVideo(): HTMLVideoElement | null {
    const videos = Array.from(document.querySelectorAll("video"));
    let best: HTMLVideoElement | null = null;
    let bestArea = 0;

    for (const video of videos) {
        if (!video.isConnected) continue;
        const rect = video.getBoundingClientRect();
        const area = rect.width * rect.height;
        if (area <= 0) continue;
        if (video.videoWidth > 0 && video.videoHeight > 0 && area > bestArea) {
            best = video;
            bestArea = area;
        }
    }

    return best;
}

function findTopControlsBar(video: HTMLVideoElement): HTMLElement | null {
    // Walk up from the <video> so we don't stop at a small inner tile wrapper
    let el: HTMLElement | null = video.parentElement;
    for (let depth = 0; el && depth < 14; depth++, el = el.parentElement) {
        const topControls = el.querySelector<HTMLElement>('[class*="topControls"]');
        if (topControls) return topControls;
    }

    // Fallback: look directly for the hover header bar in the document
    const fallback = document.querySelector<HTMLElement>('[class*="callContainer"] [class*="topControls"], [class*="topControls_"]');
    if (fallback) return fallback;

    // Last-resort fallback: locate the row holding the LIVE stream quality badge
    const badges = Array.from(document.querySelectorAll<HTMLElement>("div, span"));
    const liveBadge = badges.find(node => {
        if (node.children.length > 0) return false;
        const txt = node.textContent?.trim();
        return txt === "LIVE";
    });
    if (liveBadge) {
        let row: HTMLElement | null = liveBadge.parentElement;
        for (let depth = 0; row && depth < 6; depth++, row = row.parentElement) {
            const rect = row.getBoundingClientRect();
            if (rect.width >= 300 && rect.height >= 28 && rect.height <= 90) {
                return row;
            }
        }
    }

    return null;
}

function findStreamHeaderTarget(): { container: HTMLElement; video: VideoWithFrameCallback; } | null {
    const video = findLargestActiveVideo();
    if (!video) return null;

    const topControls = findTopControlsBar(video);
    if (!topControls) return null;

    return { container: topControls, video };
}

function updateBadgeText() {
    if (!activeBadge) return;
    if (lastStreamFps === null) {
        activeBadge.textContent = "-- fps";
        return;
    }
    if (activeVideo && (activeVideo.paused || activeVideo.ended) && !settings.store.showWhenPaused) {
        activeBadge.textContent = "";
        return;
    }
    activeBadge.textContent = formatFps(lastStreamFps);
}

function cleanupStreamBadge() {
    stopActiveSampler?.();
    stopActiveSampler = null;
    activeVideo = null;
    lastStreamFps = null;
    activeBadge?.remove();
    activeBadge = null;
}

function syncStreamHeader() {
    try {
        const target = findStreamHeaderTarget();
        if (!target) {
            if (activeBadge && !activeBadge.isConnected) {
                cleanupStreamBadge();
            }
            return;
        }

        const { container, video } = target;

        if (!activeBadge) {
            activeBadge = document.createElement("span");
            activeBadge.className = "vc-video-fps-counter vc-video-fps-counter-stream";
        }

        if (getComputedStyle(container).position === "static") {
            container.style.position = "relative";
        }

        // Mount directly inside the hover header bar so it fades in/out with the controls
        if (activeBadge.parentElement !== container) {
            container.appendChild(activeBadge);
        }

        if (activeVideo !== video) {
            stopActiveSampler?.();
            activeVideo = video;
            lastStreamFps = null;
            stopActiveSampler = startFpsSampler(video, fps => {
                lastStreamFps = fps;
                updateBadgeText();
            });
        }

        updateBadgeText();
    } catch {
        // Ignore transient DOM states during Discord channel switches
    }
}

const FpsLabel = ErrorBoundary.wrap(({ mediaRef }: { mediaRef: MediaRef; }) => {
    const [fps, setFps] = useState<number | null>(null);
    const [paused, setPaused] = useState(true);

    useEffect(() => {
        if (!settings.store.showInVideoEmbeds) return;
        const media = mediaRef?.current;
        if (!media || media.tagName !== "VIDEO") return;

        const video = media as VideoWithFrameCallback;
        const onPlay = () => setPaused(false);
        const onPause = () => setPaused(true);

        setPaused(video.paused || video.ended);
        video.addEventListener("play", onPlay);
        video.addEventListener("playing", onPlay);
        video.addEventListener("pause", onPause);
        video.addEventListener("ended", onPause);

        const stopSampler = startFpsSampler(video, setFps);

        return () => {
            stopSampler();
            video.removeEventListener("play", onPlay);
            video.removeEventListener("playing", onPlay);
            video.removeEventListener("pause", onPause);
            video.removeEventListener("ended", onPause);
        };
    }, [mediaRef]);

    if (!settings.store.showInVideoEmbeds) return null;
    if (mediaRef?.current?.tagName !== "VIDEO") return null;
    if (fps === null) return null;
    if (paused && !settings.store.showWhenPaused) return null;

    return (
        <span className="vc-video-fps-counter">
            {formatFps(fps)}
        </span>
    );
}, { noop: true });

export default definePlugin({
    name: "VideoFpsCounter",
    description: "Shows the live FPS number in small text beside the stream name (top-left after 's Screen) and in video hover controls, only visible when controls are shown",
    tags: ["Media", "Voice", "Utility"],
    authors: [Devs.lupixele],
    settings,
    patches: [
        // pass mediaRef into the video controls component
        {
            find: "renderControls(){",
            replacement: {
                match: /onToggleMuted:this.toggleMuted,(?!mediaRef:)/,
                replace: "$&mediaRef:this.mediaRef,"
            }
        },
        // render inside the video embed hover controls bar so it hides automatically with the controls
        {
            find: 'AUDIO:"AUDIO"',
            replacement: {
                match: /sliderWrapperClassName:\i.\i\}\)\}\),/,
                replace: "$&$self.renderFps({mediaRef:this?.props?.mediaRef}),"
            }
        }
    ],
    start() {
        syncStreamHeader();
        observer = new MutationObserver(scheduleSync);
        observer.observe(document.body, { childList: true, subtree: true });
    },
    stop() {
        observer?.disconnect();
        observer = null;
        pendingSync = false;
        cleanupStreamBadge();
    },
    renderFps({ mediaRef }: { mediaRef: MediaRef; }) {
        try {
            return <FpsLabel mediaRef={mediaRef} />;
        } catch {
            return null;
        }
    }
});
