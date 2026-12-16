const players = {
    ST: [
        { name: "Mbappe", rating: 91, price: 45 },
        { name: "Haaland", rating: 91, price: 57 },
        { name: "Ronaldo", rating: 92, price: 83 },
        { name: "Kane", rating: 89, price: 37 },
        { name: "Puskas", rating: 91, price: 31 }
    ],

    LW: [
        { name: "Vini Jr", rating: 90, price: 19 },
        { name: "Neymar", rating: 89, price: 18 },
        { name: "Ribery", rating: 89, price: 18 },
        { name: "Kvara", rating: 86, price: 14 }
    ],

    RW: [
        { name: "Salah", rating: 90, price: 39 },
        { name: "Yamal", rating: 89, price: 28 },
        { name: "Saka", rating: 88, price: 26 },
        { name: "Best", rating: 91, price: 59 }
    ],

    CM: [
        { name: "De Bruyne", rating: 91, price: 59 },
        { name: "Rodri", rating: 89, price: 46 },
        { name: "Pedri", rating: 98, price: 199 },
        { name: "Bellingham", rating: 90, price: 48 }
    ],

    CB: [
        { name: "Van Dijk", rating: 89, price: 48 },
        { name: "Dias", rating: 88, price: 68 },
        { name: "Rudiger", rating: 88, price: 85 },
        { name: "Saliba", rating: 87, price: 48 }
    ],

    LB: [
        { name: "Theo", rating: 87, price: 20 },
        { name: "Davies", rating: 86, price: 38 },
        { name: "robertocarlos", rating: 99, price: 94 },
        { name: "Robertson", rating: 85, price: 25 }
    ],

    RB: [
        { name: "Hakimi", rating: 87, price: 24 },
        { name: "Trent", rating: 86, price: 23 },
        { name: "Walker", rating: 84, price: 22 },
        { name: "Carvajal", rating: 85, price: 22 }
    ],

    GK: [
        { name: "Courtois", rating: 90, price: 38 },
        { name: "Alisson", rating: 89, price: 37 },
        { name: "Neuer", rating: 88, price: 45 },
        { name: "Maignan", rating: 87, price: 54 }
    ]
};

const STARTING_BUDGET = 400;
let remainingBudget = STARTING_BUDGET;
const roster = [];
const draftChoices = document.getElementById("draftChoices");
const budgetValue = document.getElementById("budgetValue");
const squadProgress = document.getElementById("squadProgress");
const statusMessage = document.getElementById("statusMessage");
const readyButton = document.getElementById("readyButton");
const positionBoxes = Array.from(document.querySelectorAll(".player"));

budgetValue.textContent = `$${remainingBudget}M`;

function updateDraftStatus() {
    const selectedCount = roster.length;
    squadProgress.textContent = `Squad: ${selectedCount}/11 players selected`;
    readyButton.disabled = selectedCount !== positionBoxes.length;
    readyButton.textContent = readyButton.disabled
        ? "Choose your full squad to continue"
        : "Ready — enter the cup";
}

function shuffle(items) {
    const shuffled = [...items];

    for (let index = shuffled.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }

    return shuffled;
}

function selectPlayer(positionBox) {
    if (positionBox.dataset.filled === "true") {
        return;
    }

    const position = positionBox.dataset.position;
    draftChoices.innerHTML = "";

    if (!players[position]) {
        statusMessage.textContent = `No player list is configured for ${position}.`;
        return;
    }

    const options = shuffle(players[position].filter(player =>
        player.price <= remainingBudget &&
        !roster.some(selectedPlayer => selectedPlayer.name === player.name)
    )).slice(0, 4);

    if (options.length === 0) {
        statusMessage.textContent = `No affordable ${position} players are available.`;
        return;
    }

    statusMessage.textContent = `Choose a ${position} player.`;

    options.forEach(player => {
        const card = document.createElement("button");
        card.classList.add("draft-card");
        card.type = "button";

        const name = document.createElement("h3");
        name.textContent = player.name;
        const rating = document.createElement("p");
        rating.textContent = `OVR ${player.rating}`;
        const price = document.createElement("p");
        price.textContent = `$${player.price}M`;
        card.append(name, rating, price);

        card.addEventListener("click", () => {
            if (player.price > remainingBudget) {
                statusMessage.textContent = "You do not have enough budget for that player.";
                return;
            }

            remainingBudget -= player.price;
            roster.push({ ...player, position });
            positionBox.innerHTML = `${player.name}<br>${player.rating}`;
            positionBox.dataset.filled = "true";
            positionBox.disabled = true;
            positionBox.setAttribute(
                "aria-label",
                `${player.name}, rating ${player.rating}, selected for ${position}`
            );
            budgetValue.textContent = `$${remainingBudget}M`;
            draftChoices.innerHTML = "";
            statusMessage.textContent = `${player.name} added to your squad for $${player.price}M.`;
            updateDraftStatus();
        });

        draftChoices.appendChild(card);
    });
}

readyButton.addEventListener("click", () => {
    if (roster.length !== positionBoxes.length) {
        statusMessage.textContent = "Select a player for every position before continuing.";
        return;
    }

    const team = {
        roster,
        budget: remainingBudget
    };
    window.location.href = `starting.html?team=${encodeURIComponent(JSON.stringify(team))}`;
});

updateDraftStatus();