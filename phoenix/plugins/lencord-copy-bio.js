// @description Adds Copy Bio and Copy Pronouns rows to user menus. Port of the Lencord CopyProfileBios plugin
// @version 1.0.0
// @author lupixele
// @permissions discord

const settings = phoenix.settings.define({
    pronouns: {
        type: "switch",
        title: "Copy Pronouns row",
        description: "Show the row when the user has pronouns set",
        default: true,
    },
});

async function fetchProfile(userId) {
    const res = await phoenix.discord.get(`/users/${userId}/profile`);
    if (!res.ok) return null;
    return await res.json();
}

function showError(message) {
    phoenix.log.warn(message);
    phoenix.ui.toast(message);
}

if (phoenix.ui.addMenuAction) {
    phoenix.ui.addMenuAction({
        target: "user",
        label: "Copy Bio",
        visible: () => true,
        onPress: async ctx => {
            const userId = ctx.userId || ctx.id;
            try {
                const profile = await fetchProfile(userId);
                const bio = profile?.user_profile?.bio?.trim();
                if (!bio) {
                    showError("This user has no bio.");
                    return;
                }
                phoenix.ui.copy(bio);
                phoenix.ui.toast("Copied user bio!");
            } catch (err) {
                showError(`Could not read the bio: ${err}`);
            }
        },
    });

    phoenix.ui.addMenuAction({
        target: "user",
        label: "Copy Pronouns",
        visible: () => settings.pronouns,
        onPress: async ctx => {
            const userId = ctx.userId || ctx.id;
            try {
                const profile = await fetchProfile(userId);
                const pronouns = profile?.user_profile?.pronouns?.trim();
                if (!pronouns) {
                    showError("This user has no pronouns set.");
                    return;
                }
                phoenix.ui.copy(pronouns);
                phoenix.ui.toast("Copied user pronouns!");
            } catch (err) {
                showError(`Could not read the pronouns: ${err}`);
            }
        },
    });
} else {
    phoenix.log.warn("This Sunbird build has no addMenuAction, so the rows are off.");
}
