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
let pollTimer: number | null = null;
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
    let bestLoaded: HTMLVideoElement | null = null;
    let bestLoadedArea = 0;
    let bestVisible: HTMLVideoElement | null = null;
    let bestVisibleArea = 0;

    for (const video of videos) {
        if (!video.isConnected) continue;
        const rect = video.getBoundingClientRect();
        const area = rect.width * rect.height;
        if (area <= 0) continue;
        if (video.videoWidth > 0 && video.videoHeight > 0 && area > bestLoadedArea) {
            bestLoaded = video;
            bestLoadedArea = area;
        }
        if (rect.width >= 200 && rect.height >= 120 && area > bestVisibleArea) {
            bestVisible = video;
            bestVisibleArea = area;
        }
    }

    return bestLoaded ?? bestVisible;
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
        const video = findLargestActiveVideo();
        if (!video) {
            if (activeBadge || activeVideo) {
                cleanupStreamBadge();
            }
            return;
        }

        if (!activeBadge) {
            activeBadge = document.createElement("span");
            activeBadge.id = "vc-video-fps-overlay";
            activeBadge.className = "vc-video-fps-counter";
        }

        // Mount on document.body in the empty top bar space so it stays visible all the time while watching a stream
        if (activeBadge.parentElement !== document.body) {
            document.body.appendChild(activeBadge);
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
        pollTimer = window.setInterval(syncStreamHeader, 1000);
    },
    stop() {
        observer?.disconnect();
        observer = null;
        if (pollTimer !== null) {
            clearInterval(pollTimer);
            pollTimer = null;
        }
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
