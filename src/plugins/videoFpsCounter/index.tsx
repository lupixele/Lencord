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

function findStreamHeaderTarget(): { container: Element; after: Element; video: VideoWithFrameCallback; } | null {
    const videos = Array.from(document.querySelectorAll("video")) as VideoWithFrameCallback[];

    for (const video of videos) {
        if (!video.videoWidth || !video.videoHeight) continue;
        const container = video.closest('[class*="callContainer"], [class*="videoWrapper"], [class*="wrapper_"], [class*="root_"]');
        if (!container) continue;

        const topControls = container.querySelector('[class*="topControls"]');
        if (!topControls) continue;

        // Prefer the title text node ending with "'s Screen" or "’s Screen"
        const candidates = Array.from(topControls.querySelectorAll("h1, h2, h3, [class*='title'], span, div"));
        const screenTitle = candidates.find(el => {
            if (el.children.length > 0) return false;
            const txt = el.textContent?.trim() ?? "";
            return txt.length > 0 && /['’]s\s+screen$/i.test(txt);
        });

        if (screenTitle?.parentElement) {
            return { container: screenTitle.parentElement, after: screenTitle, video };
        }

        // Fallback: place after the left-side title wrapper inside topControls
        const headerLeft = topControls.querySelector('[class*="titleWrapper"], [class*="headerTitle"], [class*="toolbar"] > :first-child');
        if (headerLeft) {
            return { container: headerLeft, after: headerLeft.lastElementChild ?? headerLeft, video };
        }
    }

    return null;
}

function updateBadgeText() {
    if (!activeBadge) return;
    if (lastStreamFps === null) {
        activeBadge.textContent = "";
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

        const { container, after, video } = target;

        if (!activeBadge) {
            activeBadge = document.createElement("span");
            activeBadge.className = "vc-video-fps-counter vc-video-fps-counter-stream";
        }

        // Insert right after the "<name>'s Screen" element inside the hover controls bar
        if (after === container) {
            if (activeBadge.parentElement !== container) {
                container.appendChild(activeBadge);
            }
        } else if (activeBadge.previousElementSibling !== after) {
            after.insertAdjacentElement("afterend", activeBadge);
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
