// @description Join or leave a HypeSquad house with /hypesquad. Port of the Lencord HypeSquad plugin
// @version 1.0.0
// @author lupixele
// @permissions discord

const HOUSES = { bravery: 1, brilliance: 2, balance: 3, leave: 0 };

async function changeHouse(houseId) {
    if (houseId === 0) {
        const res = await phoenix.discord.delete("/hypesquad/online");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return "Left your HypeSquad house.";
    }

    const res = await phoenix.discord.post("/hypesquad/online", { house_id: houseId });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const name = Object.keys(HOUSES).find(key => HOUSES[key] === houseId);
    return `Joined HypeSquad ${name[0].toUpperCase()}${name.slice(1)}.`;
}

phoenix.commands.register({
    name: "hypesquad",
    description: "Join or leave a HypeSquad house",
    options: [
        {
            name: "house",
            description: "House to join, or leave",
            type: "text",
            required: true,
            choices: [
                { name: "Bravery", value: "bravery" },
                { name: "Brilliance", value: "brilliance" },
                { name: "Balance", value: "balance" },
                { name: "Leave", value: "leave" },
            ],
        },
    ],
    execute: async (args, ctx) => {
        const house = String(ctx.options?.house ?? args).trim().toLowerCase();
        const houseId = HOUSES[house];
        if (houseId === undefined) {
            ctx.reply("Pick bravery, brilliance, balance or leave.");
            return;
        }

        try {
            ctx.reply(await changeHouse(houseId));
        } catch (err) {
            ctx.reply(`Could not change your house: ${err}. Discord limits how often you can change it.`);
        }
    },
});
