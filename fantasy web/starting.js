const positions = ["LW", "ST", "RW", "CM", "CM", "CM", "LB", "CB", "CB", "RB", "GK"];
const opponentNames = [
    "Iron Wolves",
    "Neon Falcons",
    "Royal Lions",
    "Storm United",
    "Crimson City",
    "North Stars",
    "Golden Vipers",
    "Rising Phoenix",
    "Coastal FC",
    "Thunder FC"
];
const firstNames = ["Alex", "Jordan", "Sam", "Taylor", "Casey", "Riley", "Jamie", "Morgan", "Drew", "Cameron"];
const lastNames = ["Stone", "Reed", "Cole", "Hayes", "Brooks", "Wells", "Parker", "Blake", "Shaw", "Flynn"];
const positionScoringWeights = {
    LW: 4,
    ST: 5,
    RW: 4,
    CM: 2,
    LB: 0.6,
    CB: 0.5,
    RB: 0.6,
    GK: 0.05
};
const tournamentContent = document.getElementById("tournamentContent");
const roundStatus = document.getElementById("roundStatus");
const playButton = document.getElementById("playButton");
const summaryButton = document.getElementById("summaryButton");
const restartButton = document.getElementById("restartButton");
const summaryPanel = document.getElementById("summaryPanel");
const topScorers = new Map();
let tournament;

function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function shuffle(items) {
    const shuffled = [...items];

    for (let index = shuffled.length - 1; index > 0; index--) {
        const swapIndex = Math.floor(Math.random() * (index + 1));
        [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
    }

    return shuffled;
}

function averageRating(roster) {
    return Math.round(roster.reduce((total, player) => total + player.rating, 0) / roster.length);
}

function readUserTeam() {
    const serializedTeam = new URLSearchParams(window.location.search).get("team");
    if (!serializedTeam) {
        throw new Error("No squad was found. Build and ready your squad before entering the cup.");
    }

    let data;
    try {
        data = JSON.parse(serializedTeam);
    } catch {
        throw new Error("Your squad data could not be read. Go back and ready your squad again.");
    }

    if (!data || !Array.isArray(data.roster) || data.roster.length !== positions.length) {
        throw new Error("Your squad needs 11 selected players before it can enter the cup.");
    }

    if (!Number.isFinite(Number(data.budget)) || Number(data.budget) < 0) {
        throw new Error("The remaining squad budget could not be read. Go back and ready your squad again.");
    }

    const roster = data.roster.map(player => {
        if (
            !player ||
            typeof player.name !== "string" ||
            !Number.isFinite(Number(player.rating)) ||
            !positions.includes(player.position)
        ) {
            throw new Error("Your squad contains an invalid player. Go back and select your squad again.");
        }

        return {
            name: player.name,
            rating: Number(player.rating),
            position: player.position
        };
    });

    return {
        name: "Your Team",
        roster,
        avgOvr: averageRating(roster),
        budget: Number(data.budget),
        isUser: true
    };
}

function makeOpponent(name) {
    const targetRating = randomInt(74, 90);
    const roster = positions.map(position => ({
        name: `${firstNames[randomInt(0, firstNames.length - 1)]} ${lastNames[randomInt(0, lastNames.length - 1)]}`,
        rating: Math.max(65, Math.min(96, targetRating + randomInt(-7, 7))),
        position
    }));

    return {
        name,
        roster,
        avgOvr: averageRating(roster),
        isUser: false
    };
}

function poissonGoals(attackingTeam, defendingTeam) {
    const expectedGoals = Math.max(
        0.25,
        Math.min(
            3.1,
            1.15 +
                (attackingTeam.avgOvr - 80) * 0.055 +
                (80 - defendingTeam.avgOvr) * 0.035
        )
    );
    const threshold = Math.exp(-expectedGoals);
    let product = 1;
    let attempts = 0;

    do {
        attempts++;
        product *= Math.random();
    } while (product > threshold && attempts < 7);

    return Math.min(attempts - 1, 6);
}

function randomScorer(team) {
    const weightedPlayers = team.roster.map(player => ({
        player,
        weight: positionScoringWeights[player.position] * player.rating / 85
    }));
    const totalWeight = weightedPlayers.reduce((total, item) => total + item.weight, 0);
    let selection = Math.random() * totalWeight;

    for (const item of weightedPlayers) {
        selection -= item.weight;
        if (selection <= 0) {
            return {
                name: item.player.name,
                minute: randomInt(1, 90)
            };
        }
    }

    return {
        name: team.roster[0].name,
        minute: randomInt(1, 90)
    };
}

function simulateMatch(home, away, knockout) {
    const homeScorers = Array.from(
        { length: poissonGoals(home, away) },
        () => randomScorer(home)
    ).sort((first, second) => first.minute - second.minute);
    const awayScorers = Array.from(
        { length: poissonGoals(away, home) },
        () => randomScorer(away)
    ).sort((first, second) => first.minute - second.minute);
    const result = {
        home,
        away,
        homeScore: homeScorers.length,
        awayScore: awayScorers.length,
        homeScorers,
        awayScorers,
        winner: null,
        tiebreaker: ""
    };

    if (knockout && result.homeScore === result.awayScore) {
        const homeWinChance = 1 / (1 + Math.exp(-(home.avgOvr - away.avgOvr) / 8));
        result.winner = Math.random() < homeWinChance ? home : away;
        result.tiebreaker = `${result.winner.name} advance on penalties`;
    } else if (knockout) {
        result.winner = result.homeScore > result.awayScore ? home : away;
    }

    return result;
}

function createGroup(name, teams) {
    const table = new Map(teams.map(team => [
        team.name,
        {
            team,
            played: 0,
            wins: 0,
            draws: 0,
            losses: 0,
            goalsFor: 0,
            goalsAgainst: 0,
            points: 0
        }
    ]));
    const pairings = [
        [[0, 3], [1, 2]],
        [[2, 0], [3, 1]],
        [[0, 1], [3, 2]]
    ];

    return {
        name,
        teams,
        table,
        rounds: pairings.map(round => round.map(([homeIndex, awayIndex]) => ({
            home: teams[homeIndex],
            away: teams[awayIndex],
            result: null
        })))
    };
}

function updateTable(table, match) {
    const home = table.get(match.home.name);
    const away = table.get(match.away.name);
    home.played++;
    away.played++;
    home.goalsFor += match.homeScore;
    home.goalsAgainst += match.awayScore;
    away.goalsFor += match.awayScore;
    away.goalsAgainst += match.homeScore;

    if (match.homeScore > match.awayScore) {
        home.wins++;
        home.points += 3;
        away.losses++;
    } else if (match.homeScore < match.awayScore) {
        away.wins++;
        away.points += 3;
        home.losses++;
    } else {
        home.draws++;
        away.draws++;
        home.points++;
        away.points++;
    }
}

function sortedStandings(group) {
    return [...group.table.values()].sort((first, second) =>
        second.points - first.points ||
        (second.goalsFor - second.goalsAgainst) - (first.goalsFor - first.goalsAgainst) ||
        second.goalsFor - first.goalsFor ||
        second.team.avgOvr - first.team.avgOvr ||
        first.team.name.localeCompare(second.team.name)
    );
}

function renderScorers(team, scorers) {
    const summary = scorers.length
        ? scorers.map(scorer => `${escapeHtml(scorer.name)} ${scorer.minute}'`).join(", ")
        : "No goals";

    return `<p class="scorers"><strong>${escapeHtml(team.name)}:</strong> ${summary}</p>`;
}

function recordScorers(match) {
    for (const [team, scorers] of [
        [match.home, match.homeScorers],
        [match.away, match.awayScorers]
    ]) {
        for (const scorer of scorers) {
            const key = `${team.name}:${scorer.name}`;
            const record = topScorers.get(key) || {
                name: scorer.name,
                team: team.name,
                goals: 0
            };
            record.goals++;
            topScorers.set(key, record);
        }
    }
}

function sortedTopScorers() {
    return [...topScorers.values()].sort((first, second) =>
        second.goals - first.goals ||
        first.name.localeCompare(second.name) ||
        first.team.localeCompare(second.team)
    );
}

function renderTopScorers() {
    const scorers = sortedTopScorers();
    if (scorers.length === 0) {
        return `
            <section class="top-scorers">
                <h2>Top Scorer Bracket</h2>
                <p>Golden Boot race — no goals scored yet.</p>
            </section>
        `;
    }

    const rows = scorers.slice(0, 10).map((scorer, index) => `
        <tr>
            <td>${index + 1}</td>
            <td>${escapeHtml(scorer.name)}</td>
            <td>${escapeHtml(scorer.team)}</td>
            <td><strong>${scorer.goals}</strong></td>
        </tr>
    `).join("");

    return `
        <section class="top-scorers">
            <h2>Top Scorer Bracket</h2>
            <p>Golden Boot race — updates after every match.</p>
            <div class="table-wrap">
                <table>
                    <thead><tr><th>#</th><th>Player</th><th>Team</th><th>Goals</th></tr></thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
        </section>
    `;
}

function renderMatch(match, label) {
    const homeClass = match.home.isUser ? "user-team" : "";
    const awayClass = match.away.isUser ? "user-team" : "";
    const tiebreaker = match.tiebreaker
        ? `<p class="advancement">${escapeHtml(match.tiebreaker)}</p>`
        : "";

    return `
        <article class="match score-box">
            <h4>${escapeHtml(label)}</h4>
            <div class="scoreline">
                <span class="${homeClass}">${escapeHtml(match.home.name)}<small class="team-rating">OVR ${match.home.avgOvr}</small></span>
                <strong class="score">${match.homeScore} - ${match.awayScore}</strong>
                <span class="${awayClass}">${escapeHtml(match.away.name)}<small class="team-rating">OVR ${match.away.avgOvr}</small></span>
            </div>
            ${renderScorers(match.home, match.homeScorers)}
            ${renderScorers(match.away, match.awayScorers)}
            ${tiebreaker}
        </article>
    `;
}

function renderGroup(group) {
    const standings = sortedStandings(group);
    const groupStageComplete = tournament.groupRound === 3;
    const rows = standings.map((standing, index) => {
        const qualifiedClass = groupStageComplete && index < 2 ? "qualified" : "";
        const userClass = standing.team.isUser ? "user-team" : "";
        const goalDifference = standing.goalsFor - standing.goalsAgainst;

        return `
            <tr class="${qualifiedClass}">
                <td>${index + 1}</td>
                <td class="${userClass}">${escapeHtml(standing.team.name)} <small>(${standing.team.avgOvr})</small></td>
                <td>${standing.played}</td>
                <td>${standing.wins}</td>
                <td>${standing.draws}</td>
                <td>${standing.losses}</td>
                <td>${goalDifference > 0 ? "+" : ""}${goalDifference}</td>
                <td><strong>${standing.points}</strong></td>
            </tr>
        `;
    }).join("");
    const qualificationMessage = groupStageComplete
        ? "Top two teams qualify for the cup semifinals."
        : "Play matches to update the standings.";
    const playedMatches = group.rounds.flat().filter(fixture => fixture.result).length;

    return `
        <section class="group">
            <h3>Group ${group.name}</h3>
            <div class="table-wrap">
                <table>
                    <thead>
                        <tr><th>#</th><th>Team (OVR)</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr>
                    </thead>
                    <tbody>${rows}</tbody>
                </table>
            </div>
            <p class="advancement">Matches played: ${playedMatches}/6</p>
            <p class="advancement">${qualificationMessage}</p>
        </section>
    `;
}

function createCupFixtures() {
    return {
        semifinals: [
            {
                label: "Semifinal 1",
                home: null,
                away: null,
                homePlaceholder: "Group A 1st",
                awayPlaceholder: "Group B 2nd",
                result: null
            },
            {
                label: "Semifinal 2",
                home: null,
                away: null,
                homePlaceholder: "Group B 1st",
                awayPlaceholder: "Group A 2nd",
                result: null
            }
        ],
        final: {
            label: "Cup final",
            home: null,
            away: null,
            homePlaceholder: "Semifinal 1 winner",
            awayPlaceholder: "Semifinal 2 winner",
            result: null
        }
    };
}

function renderCupFixture(fixture) {
    const home = fixture.home
        ? escapeHtml(fixture.home.name)
        : escapeHtml(fixture.homePlaceholder);
    const away = fixture.away
        ? escapeHtml(fixture.away.name)
        : escapeHtml(fixture.awayPlaceholder);
    const winner = fixture.result
        ? `<p class="advancement">${escapeHtml(fixture.result.winner.name)} advances</p>`
        : "";

    return `
        <article class="bracket-fixture">
            <h4>${escapeHtml(fixture.label)}</h4>
            <p>${home} <span>vs</span> ${away}</p>
            ${winner}
        </article>
    `;
}

function renderSummary() {
    const final = tournament.cup.final.result;
    const runnerUp = final.winner === final.home ? final.away : final.home;
    const scorers = sortedTopScorers();
    const goldenBootLeaders = scorers.length > 0
        ? scorers.filter(scorer => scorer.goals === scorers[0].goals)
        : [];
    const goldenBoot = goldenBootLeaders.length > 0
        ? goldenBootLeaders.map(scorer =>
            `<p>${escapeHtml(scorer.name)} (${escapeHtml(scorer.team)}) — ${scorer.goals} goals</p>`
        ).join("")
        : "<p>No goals scored.</p>";

    return `
        <h2>Tournament Summary</h2>
        <div class="summary-results">
            <article class="summary-entry">
                <h3>1st Place</h3>
                <p>${escapeHtml(tournament.champion.name)}</p>
            </article>
            <article class="summary-entry">
                <h3>2nd Place</h3>
                <p>${escapeHtml(runnerUp.name)}</p>
            </article>
            <article class="summary-entry">
                <h3>Golden Boot</h3>
                ${goldenBoot}
            </article>
        </div>
    `;
}

function createGroupSchedule(groupA, groupB) {
    const schedule = [];

    for (let roundIndex = 0; roundIndex < 3; roundIndex++) {
        for (const group of [groupA, groupB]) {
            group.rounds[roundIndex].forEach((fixture, matchIndex) => {
                schedule.push({
                    group,
                    fixture,
                    matchday: roundIndex + 1,
                    matchNumber: matchIndex + 1
                });
            });
        }
    }

    return schedule;
}

function renderTournament() {
    const complete = tournament.stage === "complete";
    let status;

    if (tournament.stage === "groups") {
        const nextMatch = tournament.groupSchedule[tournament.groupFixtureIndex];
        status = `Up next: Group ${nextMatch.group.name} — Matchday ${nextMatch.matchday}, Match ${nextMatch.matchNumber}`;
    } else if (tournament.stage === "semifinals") {
        status = `Up next: ${tournament.cup.semifinals[tournament.semiFinalIndex].label}`;
    } else if (tournament.stage === "final") {
        status = "Up next: Cup final";
    } else {
        status = `Tournament complete — ${tournament.champion.name} won the cup.`;
    }

    const champion = complete
        ? `
            <section class="champion">
                <h2>Cup champion: ${escapeHtml(tournament.champion.name)}</h2>
                <p>Your squad OVR: ${tournament.userTeam.avgOvr} | Budget left: $${tournament.userTeam.budget}M</p>
            </section>
        `
        : "";
    const activeMatch = tournament.currentMatch
        ? renderMatch(tournament.currentMatch.result, tournament.currentMatch.label)
        : `<p class="score-placeholder">Press Play to simulate the first match.</p>`;

    tournamentContent.innerHTML = `
        ${champion}
        <section class="team-summary">
            <h2>Your Team</h2>
            <p>Squad OVR: ${tournament.userTeam.avgOvr} | Budget left: $${tournament.userTeam.budget}M</p>
        </section>
        <section class="active-match" aria-live="polite">${activeMatch}</section>
        <h2>Group stage</h2>
        <div class="groups">${renderGroup(tournament.groupA)}${renderGroup(tournament.groupB)}</div>
        <section>
            <h2>Cup bracket</h2>
            <div class="bracket">
                <div class="round">
                    <h3>Semifinals</h3>
                    ${tournament.cup.semifinals.map(renderCupFixture).join("")}
                </div>
                <div class="round">
                    <h3>Final</h3>
                    ${renderCupFixture(tournament.cup.final)}
                </div>
            </div>
        </section>
        ${renderTopScorers()}
    `;
    roundStatus.textContent = status;
    playButton.disabled = complete;
    summaryButton.hidden = !complete;
    restartButton.hidden = !complete;
}

function advanceTournament() {
    if (tournament.stage === "groups") {
        const scheduledMatch = tournament.groupSchedule[tournament.groupFixtureIndex];
        scheduledMatch.fixture.result = simulateMatch(
            scheduledMatch.fixture.home,
            scheduledMatch.fixture.away,
            false
        );
        recordScorers(scheduledMatch.fixture.result);
        updateTable(scheduledMatch.group.table, scheduledMatch.fixture.result);
        tournament.currentMatch = {
            result: scheduledMatch.fixture.result,
            label: `Group ${scheduledMatch.group.name} — Matchday ${scheduledMatch.matchday}, Match ${scheduledMatch.matchNumber}`
        };
        tournament.groupFixtureIndex++;
        tournament.groupRound = Math.floor(tournament.groupFixtureIndex / 4);

        if (tournament.groupFixtureIndex === tournament.groupSchedule.length) {
            const groupAStandings = sortedStandings(tournament.groupA);
            const groupBStandings = sortedStandings(tournament.groupB);
            tournament.cup.semifinals[0].home = groupAStandings[0].team;
            tournament.cup.semifinals[0].away = groupBStandings[1].team;
            tournament.cup.semifinals[1].home = groupBStandings[0].team;
            tournament.cup.semifinals[1].away = groupAStandings[1].team;
            tournament.stage = "semifinals";
        }
    } else if (tournament.stage === "semifinals") {
        const fixture = tournament.cup.semifinals[tournament.semiFinalIndex];
        fixture.result = simulateMatch(fixture.home, fixture.away, true);
        recordScorers(fixture.result);
        tournament.currentMatch = {
            result: fixture.result,
            label: fixture.label
        };
        tournament.semiFinalIndex++;

        if (tournament.semiFinalIndex === tournament.cup.semifinals.length) {
            tournament.cup.final.home = tournament.cup.semifinals[0].result.winner;
            tournament.cup.final.away = tournament.cup.semifinals[1].result.winner;
            tournament.stage = "final";
        }
    } else if (tournament.stage === "final") {
        tournament.cup.final.result = simulateMatch(
            tournament.cup.final.home,
            tournament.cup.final.away,
            true
        );
        recordScorers(tournament.cup.final.result);
        tournament.currentMatch = {
            result: tournament.cup.final.result,
            label: tournament.cup.final.label
        };
        tournament.champion = tournament.cup.final.result.winner;
        tournament.stage = "complete";
    }

    renderTournament();
}

function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;"
    })[character]);
}

playButton.addEventListener("click", advanceTournament);
summaryButton.addEventListener("click", () => {
    if (tournament.stage !== "complete") {
        return;
    }

    summaryPanel.hidden = !summaryPanel.hidden;
    summaryButton.textContent = summaryPanel.hidden ? "View Summary" : "Hide Summary";
    if (!summaryPanel.hidden) {
        summaryPanel.innerHTML = renderSummary();
    }
});
restartButton.addEventListener("click", () => {
    if (tournament.stage === "complete") {
        window.location.href = "game.html";
    }
});

try {
    const userTeam = readUserTeam();
    const teams = shuffle([
        userTeam,
        ...shuffle(opponentNames).slice(0, 7).map(makeOpponent)
    ]);

    tournament = {
        userTeam,
        groupA: createGroup("A", teams.slice(0, 4)),
        groupB: createGroup("B", teams.slice(4, 8)),
        groupRound: 0,
        groupFixtureIndex: 0,
        stage: "groups",
        cup: createCupFixtures(),
        semiFinalIndex: 0,
        currentMatch: null,
        champion: null
    };
    tournament.groupSchedule = createGroupSchedule(tournament.groupA, tournament.groupB);
    renderTournament();
} catch (error) {
    const message = document.createElement("p");
    message.className = "error";
    message.textContent = error.message;
    tournamentContent.replaceChildren(message);
    roundStatus.textContent = "The cup could not be prepared.";
}
