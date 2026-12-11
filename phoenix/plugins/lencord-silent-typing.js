// @description Hides that you are typing. Port of the Lencord SilentTyping plugin
// @version 1.0.0
// @author lupixele
// @permissions discord

const settings = phoenix.settings.define({
    enabled: {
        type: "switch",
        title: "Hide typing",
        description: "Stop sending typing events to Discord",
        default: true,
    },
    allow: {
        type: "text",
        title: "Always show typing in",
        description: "Comma-separated channel IDs that still show you typing",
        default: "",
    },
});

function channelIdFromPath(path) {
    const match = /^\/channels\/(\d+)\/typing$/.exec(path.split("?")[0]);
    return match ? match[1] : null;
}

phoenix.discord.onRequest({ method: "POST", pathSuffix: "/typing" }, req => {
    if (!settings.enabled) return;
    const channelId = channelIdFromPath(req.path);
    if (!channelId) return;

    const allowed = settings.allow.split(",").map(id => id.trim()).filter(Boolean);
    if (allowed.includes(channelId)) return;

    return false;
});
