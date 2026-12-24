(function () {
  "use strict";

  const DATA = window.FANTASY_DATA;
  const E = window.FantasyEngine;
  const POOL = DATA.PLAYERS;
  const FORMATION = DATA.CUP_FORMATION;
  const SLOTS = FORMATION.slots;
  const STORAGE_KEY = "cup.v1";

  const main = document.querySelector(".game-main");
  const draftView = document.getElementById("draftView");
  const cupView = document.getElementById("cupView");
  const summaryView = document.getElementById("summaryView");
  const draftDugout = document.getElementById("draftDugout");
  const pitch = document.getElementById("pitch");
  const pitchTitle = document.getElementById("pitchTitle");
  const scoutBoard = document.getElementById("scoutBoard");
  const cupContent = document.getElementById("cupContent");
  const summaryContent = document.getElementById("summaryContent");
  const toastEl = document.getElementById("toast");

  let state;
  let selectedSlot = null;
  let toastTimer = null;
  const armed = { action: null, timer: null };

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function freshState() {
    return {
      version: 1,
      view: "draft",
      teamName: DATA.CUP_TEAM_NAME,
      budget: DATA.CUP_BUDGET,
      roster: [],
      tournament: null
    };
  }

  function normalizeRoster(rawRoster) {
    const seen = new Set();
    const clean = [];
    (Array.isArray(rawRoster) ? rawRoster : []).forEach(function (entry) {
      if (!entry || seen.has(entry.slot)) return;
      const slot = SLOTS.find(function (item) { return item.id === entry.slot; });
      if (!slot) return;
      const player = (POOL[slot.position] || []).find(function (item) { return item.name === entry.name; });
      if (!player) return;
      seen.add(slot.id);
      clean.push({
        slot: slot.id,
        position: slot.position,
        name: player.name,
        rating: player.rating,
        price: player.price
      });
    });
    return clean;
  }

  function loadState() {
    const raw = E.load(STORAGE_KEY, null);
    if (!raw || typeof raw !== "object") return freshState();

    const roster = normalizeRoster(raw.roster);
    const spent = roster.reduce(function (sum, player) { return sum + player.price; }, 0);
    const budget = typeof raw.budget === "number" && Number.isFinite(raw.budget)
      ? Math.max(0, Math.min(DATA.CUP_BUDGET, raw.budget))
      : DATA.CUP_BUDGET - spent;

    const loaded = {
      version: 1,
      view: ["draft", "cup", "summary"].indexOf(raw.view) !== -1 ? raw.view : "draft",
      teamName: raw.teamName || DATA.CUP_TEAM_NAME,
      budget: budget,
      roster: roster,
      tournament: raw.tournament || null
    };

    if (!loaded.tournament && (loaded.view === "cup" || loaded.view === "summary")) {
      loaded.view = "draft";
    }
    if (loaded.view === "cup" && loaded.roster.length < SLOTS.length) {
      loaded.view = "draft";
    }
    return loaded;
  }

  function saveState() {
    E.save(STORAGE_KEY, state);
  }

  function slotById(id) {
    return SLOTS.find(function (slot) { return slot.id === id; });
  }

  function rosterEntry(slotId) {
    return state.roster.find(function (player) { return player.slot === slotId; });
  }

  function firstEmptySlot() {
    const empty = SLOTS.find(function (slot) {
      return !state.roster.some(function (player) { return player.slot === slot.id; });
    });
    return empty ? empty.id : null;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove("is-visible");
    }, 2600);
  }

  function scrollTop() {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function clearArmed() {
    armed.action = null;
    clearTimeout(armed.timer);
    armed.timer = null;
  }

  function armAction(action, message) {
    clearTimeout(armed.timer);
    armed.action = action;
    armed.timer = setTimeout(function () {
      armed.action = null;
      if (state.view === "draft") renderDraft();
      if (state.view === "cup") renderCup();
    }, 3500);
    showToast(message);
  }

  /* ---------------------------------------------------------------
     Draft view
  --------------------------------------------------------------- */
  function renderPitch() {
    const rows = FORMATION.rows.map(function (slotIds) {
      const cells = slotIds.map(function (slotId) {
        const slot = slotById(slotId);
        const player = rosterEntry(slotId);

        if (player) {
          return (
            '<button class="slot is-filled" type="button" data-action="remove" data-slot="' + slot.id + '"' +
            ' aria-label="' + escapeHtml(player.name) + ', rating ' + player.rating + ', ' + slot.label + '. Remove player and refund ' + E.formatMoney(player.price) + '">' +
              '<span class="slot-name">' + escapeHtml(player.name) + "</span>" +
              '<span class="slot-meta"><span class="slot-rating">' + player.rating + "</span><span>" + slot.label + "</span></span>" +
              '<span class="slot-x" aria-hidden="true">×</span>' +
            "</button>"
          );
        }

        const selected = selectedSlot === slot.id;
        return (
          '<button class="slot' + (selected ? " is-selected" : "") + '" type="button" data-action="slot" data-slot="' + slot.id + '"' +
          ' aria-pressed="' + selected + '" aria-label="' + slot.label + ", " + slot.role + ' position, empty. ' + (selected ? "Selected." : "Select to pick a player.") + '">' +
            "<span>" + slot.label + "</span>" +
            '<span class="slot-role">' + slot.role + "</span>" +
          "</button>"
        );
      }).join("");
      return '<div class="pitch-row">' + cells + "</div>";
    }).join("");

    pitch.innerHTML =
      '<span class="pitch-box pitch-box-top" aria-hidden="true"></span>' +
      '<span class="pitch-box pitch-box-bottom" aria-hidden="true"></span>' +
      rows;
  }

  function renderDraftDugout() {
    const spent = DATA.CUP_BUDGET - state.budget;
    const budgetPct = E.clamp((state.budget / DATA.CUP_BUDGET) * 100, 0, 100);
    const minNeed = E.minCompletionCost(state.roster, SLOTS, POOL, []);
    const minLabel = Number.isFinite(minNeed) ? E.formatMoney(minNeed) : "—";
    const isArmed = armed.action === "reset";

    draftDugout.innerHTML =
      "<div>" +
        '<span class="dugout-kicker">Cup Run · Draft</span>' +
        "<h1>Build your XI</h1>" +
        "<p>" + state.roster.length + " of " + SLOTS.length + " players signed for " + E.formatMoney(spent) + ". Pick a position, then choose from the scout board.</p>" +
      "</div>" +
      '<div class="dugout-stats">' +
        '<div class="stat-block budget-block">' +
          '<span class="stat-label">Budget left</span>' +
          '<span class="stat-value">' + E.formatMoney(state.budget) + "</span>" +
          '<div class="budget-bar" aria-hidden="true"><span style="width: ' + budgetPct.toFixed(1) + '%"></span></div>' +
        "</div>" +
        '<div class="stat-block">' +
          '<span class="stat-label">Squad</span>' +
          '<span class="stat-value">' + state.roster.length + "<small>/" + SLOTS.length + "</small></span>" +
        "</div>" +
        '<div class="stat-block">' +
          '<span class="stat-label">Cheapest finish</span>' +
          '<span class="stat-value">' + minLabel + "</span>" +
        "</div>" +
        '<div class="dugout-actions">' +
          '<button class="btn btn-outline btn-sm" type="button" data-action="undo"' + (state.roster.length ? "" : " disabled") + ">Undo last pick</button>" +
          '<button class="btn btn-sm ' + (isArmed ? "btn-red" : "btn-outline") + '" type="button" data-action="reset"' + (state.roster.length ? "" : " disabled") + ">" + (isArmed ? "Confirm reset" : "Reset squad") + "</button>" +
        "</div>" +
      "</div>";
  }

  function renderOffer(slot, option) {
    return (
      '<button class="offer" type="button" data-action="pick" data-slot="' + slot.id + '" data-name="' + escapeHtml(option.name) + '"' +
      (option.canPick ? "" : " disabled") +
      ' aria-label="' + escapeHtml(option.name) + ", rating " + option.rating + ", " + E.formatMoney(option.price) + (option.canPick ? ". Sign player." : ". " + option.reason + ".") + '">' +
        "<span>" +
          '<span class="offer-name">' + escapeHtml(option.name) + "</span>" +
          '<span class="offer-sub">' + slot.role + " · " + slot.position + "</span>" +
        "</span>" +
        '<span class="offer-ovr" aria-hidden="true">' + option.rating + "</span>" +
        '<span class="offer-price">' + E.formatMoney(option.price) + "</span>" +
        (option.canPick ? "" : '<span class="offer-reason">' + option.reason + "</span>") +
      "</button>"
    );
  }

  function renderScoutBoard() {
    if (!selectedSlot) {
      if (state.roster.length >= SLOTS.length) {
        const team = E.createUserTeam(state.roster, state.teamName, "cup");
        scoutBoard.innerHTML =
          '<div class="board-head">' +
            "<div><h2>Squad complete</h2><p>All eleven positions are filled. Check your balance before entering the cup.</p></div>" +
            '<span class="board-tag">' + SLOTS.length + "/" + SLOTS.length + "</span>" +
          "</div>" +
          '<div class="board-body">' +
            '<div class="board-empty">' +
              '<span class="board-icon" aria-hidden="true">✓</span>' +
              "<h2>Ready for the cup?</h2>" +
              "<p>Team rating <strong>" + team.overall + "</strong> · Attack <strong>" + team.attack.toFixed(1) + "</strong> · Defence <strong>" + team.defence.toFixed(1) + "</strong>. You have " + E.formatMoney(state.budget) + " left in the bank.</p>" +
              '<button class="btn btn-dark btn-wide" type="button" data-action="start-cup">Enter the Cup</button>' +
              '<p class="board-hint" style="margin-top: 12px;">Changed your mind? Tap any filled player on the pitch to remove them and get the money back.</p>' +
            "</div>" +
          "</div>";
      } else {
        scoutBoard.innerHTML =
          '<div class="board-head">' +
            "<div><h2>Scout board</h2><p>Select an empty position on the pitch to see every player available for it.</p></div>" +
            '<span class="board-tag">' + state.roster.length + "/" + SLOTS.length + "</span>" +
          "</div>" +
          '<div class="board-body">' +
            '<div class="board-empty">' +
              '<span class="board-icon" aria-hidden="true">XI</span>' +
              "<h2>Pick a position</h2>" +
              "<p>Your budget is " + E.formatMoney(DATA.CUP_BUDGET) + " for eleven players. Prices are in millions, so a $48M player costs $48M of that budget.</p>" +
              '<ul class="tip-list">' +
                "<li>Tap any empty circle on the pitch, or continue below.</li>" +
                "<li>Compare rating and price in the list. Options you cannot afford are greyed out.</li>" +
                "<li>Tap a signed player to remove them, or use Undo for your last pick.</li>" +
              "</ul>" +
              '<button class="btn btn-lime btn-wide" type="button" data-action="next-slot">Continue drafting</button>' +
            "</div>" +
          "</div>";
      }
      return;
    }

    const slot = slotById(selectedSlot);
    const options = E.getDraftOptions(slot, state.roster, SLOTS, POOL, state.budget, []);
    const hasBlocked = options.some(function (option) { return !option.canPick; });

    scoutBoard.innerHTML =
      '<div class="board-head">' +
        "<div>" +
          "<h2>Scout · " + slot.label + "</h2>" +
          "<p>Choose one " + slot.role.toLowerCase() + " (" + slot.position + "). Every available player is listed once, so there are no rerolls.</p>" +
        "</div>" +
        '<span class="board-tag">' + (state.roster.length + 1) + " of " + SLOTS.length + "</span>" +
      "</div>" +
      '<div class="board-body">' +
        (options.length
          ? '<div class="offer-list">' + options.map(function (option) { return renderOffer(slot, option); }).join("") + "</div>"
          : '<p class="empty-note">No players are available for this position. Undo a pick or reset your squad.</p>') +
        '<p class="board-hint" style="margin-top: 12px;">' +
          (hasBlocked
            ? "<strong>Greyed-out players</strong> would leave too little money to fill your remaining positions safely."
            : "Highest rating appears first. Your remaining budget is <strong>" + E.formatMoney(state.budget) + "</strong>.") +
        "</p>" +
      "</div>";
  }

  function renderDraft() {
    pitchTitle.textContent = state.teamName + " · " + FORMATION.name;
    renderDraftDugout();
    renderPitch();
    renderScoutBoard();
  }

  /* ---------------------------------------------------------------
     Draft actions
  --------------------------------------------------------------- */
  function pickPlayer(slotId, name) {
    const slot = slotById(slotId);
    if (!slot || rosterEntry(slotId)) return;
    const player = (POOL[slot.position] || []).find(function (item) { return item.name === name; });
    if (!player) return;

    const testEntry = { slot: slot.id, position: slot.position, name: player.name, rating: player.rating, price: player.price };
    const testRoster = state.roster.concat([testEntry]);
    const budgetLeft = state.budget - player.price;

    if (budgetLeft < 0) {
      showToast("You do not have enough budget for " + player.name + ".");
      return;
    }
    if (E.minCompletionCost(testRoster, SLOTS, POOL, []) > budgetLeft) {
      showToast(player.name + " would leave too little budget to complete your squad.");
      renderDraft();
      return;
    }

    clearArmed();
    state.budget = budgetLeft;
    state.roster.push(testEntry);
    selectedSlot = firstEmptySlot();
    saveState();
    renderDraft();
    showToast(player.name + " signs for " + E.formatMoney(player.price) + ". " + E.formatMoney(state.budget) + " left.");
  }

  function removePlayer(slotId) {
    const entry = rosterEntry(slotId);
    if (!entry) return;
    clearArmed();
    state.budget += entry.price;
    state.roster = state.roster.filter(function (player) { return player.slot !== slotId; });
    selectedSlot = slotId;
    saveState();
    renderDraft();
    showToast(entry.name + " removed. " + E.formatMoney(entry.price) + " refunded.");
  }

  function undoLastPick() {
    if (state.roster.length === 0) return;
    const last = state.roster[state.roster.length - 1];
    clearArmed();
    state.roster.pop();
    state.budget += last.price;
    selectedSlot = last.slot;
    saveState();
    renderDraft();
    showToast("Undid the " + last.name + " signing. " + E.formatMoney(last.price) + " refunded.");
  }

  function resetSquad(message) {
    clearArmed();
    state = freshState();
    selectedSlot = firstEmptySlot();
    saveState();
    render();
    showToast(message || "Squad reset. Your full budget is back.");
  }

  function buildTournament() {
    const userTeam = E.createUserTeam(state.roster, state.teamName, "cup");
    const rivals = E.shuffle(DATA.AI_TEAMS).map(E.createAiTeam);
    const teams = [userTeam].concat(rivals);
    const groups = {
      A: ["YOU", rivals[0].id, rivals[1].id, rivals[2].id],
      B: [rivals[3].id, rivals[4].id, rivals[5].id, rivals[6].id]
    };
    return E.createCupTournament(teams, groups);
  }

  function startCup() {
    if (state.roster.length !== SLOTS.length) {
      showToast("Fill all eleven positions before entering the cup.");
      return;
    }
    clearArmed();
    state.tournament = buildTournament();
    state.view = "cup";
    selectedSlot = null;
    saveState();
    render();
    scrollTop();
    showToast("The cup is underway. Good luck!");
  }

  /* ---------------------------------------------------------------
     Cup view
  --------------------------------------------------------------- */
  function currentUpcomingFixture(tournament) {
    if (tournament.stage === "groups") {
      return E.userFixtureForRound(tournament, "group", tournament.round);
    }
    if (tournament.stage === "knockout") {
      const stageName = tournament.round === 0 ? "sf" : "final";
      return E.userFixtureForRound(tournament, stageName, tournament.round);
    }
    return null;
  }

  function roundChipLabel(tournament, fixture) {
    if (tournament.stage === "groups") {
      return "Group " + fixture.group + " · Matchday " + (tournament.round + 1) + " of 3";
    }
    return fixture.stage === "sf" ? "Semi-final" : "Final";
  }

  function playButtonLabel(tournament) {
    if (tournament.stage === "groups") return "Play matchday " + (tournament.round + 1);
    return tournament.round === 0 ? "Play semi-finals" : "Play final";
  }

  function upcomingReport(tournament, fixture) {
    if (tournament.stage === "groups") {
      if (tournament.round === 0) return "Your cup campaign starts here. Every team plays three group matches; the top two in each group reach the semi-finals.";
      if (tournament.round === 1) return "Matchday two. Points are starting to matter, and goal difference could decide who advances.";
      return "Final group match. Win and you are almost certainly through — a draw or a loss may still be enough depending on the other result.";
    }
    if (fixture.stage === "sf") return "Both semi-finals are played together. Win your tie and you are through to the final.";
    return "One match decides the cup. If the scores are level after normal time, the tie goes to a penalty shoot-out.";
  }

  function statusTextFor(tournament) {
    if (tournament.stage === "groups") {
      return "Your match and the other group fixtures are simulated when you press play, then the tables update.";
    }
    return tournament.round === 0
      ? "Both semi-finals are simulated together. A draw goes to penalties."
      : "The final is simulated in one go. A draw goes to penalties.";
  }

  function teamCrestHtml(team) {
    return '<div class="team-crest" style="background: ' + team.color + '">' + escapeHtml(team.short) + "</div>";
  }

  function renderUpcomingCard(tournament) {
    const fixture = currentUpcomingFixture(tournament);
    if (!fixture) return "";

    const home = E.teamById(tournament, fixture.home);
    const away = E.teamById(tournament, fixture.away);

    return (
      '<div class="matchday-card">' +
        '<div class="matchday-top">' +
          '<span class="round-chip">' + roundChipLabel(tournament, fixture) + "</span>" +
          "<span>Kick-off next</span>" +
        "</div>" +
        '<div class="scoreline-big">' +
          '<div class="team-side' + (home.isUser ? " is-user" : "") + '">' +
            teamCrestHtml(home) +
            '<span class="team-name-big">' + escapeHtml(home.name) + "</span>" +
            '<span class="team-rating">OVR ' + home.overall + " · ATK " + home.attack.toFixed(1) + "</span>" +
          "</div>" +
          '<div class="score-middle">' +
            '<span class="score-big vs">VS</span>' +
            '<span class="score-note">' + (home.isUser || away.isUser ? "Your match" : "Neutral fixture") + "</span>" +
          "</div>" +
          '<div class="team-side away' + (away.isUser ? " is-user" : "") + '">' +
            teamCrestHtml(away) +
            '<span class="team-name-big">' + escapeHtml(away.name) + "</span>" +
            '<span class="team-rating">OVR ' + away.overall + " · DEF " + away.defence.toFixed(1) + "</span>" +
          "</div>" +
        "</div>" +
        '<div class="match-report">' + upcomingReport(tournament, fixture) + "</div>" +
        '<div class="match-actions">' +
          '<button class="btn btn-lime" type="button" data-action="play-round">' + playButtonLabel(tournament) + "</button>" +
          '<p class="status-text">' + statusTextFor(tournament) + "</p>" +
        "</div>" +
      "</div>"
    );
  }

  function renderCupDugout(tournament) {
    const user = E.teamById(tournament, "YOU");
    const isArmed = armed.action === "abandon";
    let stageName = "Group stage · Matchday " + (tournament.round + 1) + " of 3";
    if (tournament.stage === "knockout") {
      stageName = tournament.round === 0 ? "Knockout · Semi-finals" : "Knockout · Final";
    }

    return (
      '<div class="dugout">' +
        "<div>" +
          '<span class="dugout-kicker">Cup Run · ' + stageName + "</span>" +
          "<h1>" + escapeHtml(user.name) + "</h1>" +
          "<p>" + stageName + ". " + E.formatMoney(state.budget) + " of your budget is still unspent.</p>" +
        "</div>" +
        '<div class="dugout-stats">' +
          '<div class="stat-block"><span class="stat-label">Team rating</span><span class="stat-value">' + user.overall + "</span></div>" +
          '<div class="stat-block"><span class="stat-label">Attack</span><span class="stat-value">' + user.attack.toFixed(1) + "</span></div>" +
          '<div class="stat-block"><span class="stat-label">Defence</span><span class="stat-value">' + user.defence.toFixed(1) + "</span></div>" +
          '<div class="dugout-actions">' +
            '<button class="btn btn-sm ' + (isArmed ? "btn-red" : "btn-outline") + '" type="button" data-action="abandon">' + (isArmed ? "Confirm abandon" : "Abandon run") + "</button>" +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  function renderTable(tournament, groupKey) {
    const standings = E.computeStandings(tournament, groupKey);
    const hasResults = tournament.fixtures.some(function (match) {
      return match.stage === "group" && match.group === groupKey && match.played;
    });

    const rows = standings.map(function (row, index) {
      const team = E.teamById(tournament, row.id);
      const classes = [];
      if (hasResults && index < 2) classes.push("is-qualified");
      if (row.id === "YOU") classes.push("is-user");
      return (
        '<tr class="' + classes.join(" ") + '">' +
          "<td>" + (index + 1) + "</td>" +
          '<td><span class="team-dot" style="background: ' + team.color + '"></span>' + escapeHtml(team.name) + "</td>" +
          "<td>" + row.played + "</td>" +
          "<td>" + row.won + "</td>" +
          "<td>" + row.drawn + "</td>" +
          "<td>" + row.lost + "</td>" +
          "<td>" + (row.gd > 0 ? "+" : "") + row.gd + "</td>" +
          "<td><strong>" + row.points + "</strong></td>" +
        "</tr>"
      );
    }).join("");

    return (
      '<div class="table-card">' +
        '<div class="panel-head"><h2>Group ' + groupKey + "</h2><span>" + (hasResults ? "Top two advance" : "Not started") + "</span></div>" +
        '<div class="table-scroll">' +
          '<table class="standings">' +
            "<thead><tr><th>#</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GD</th><th>Pts</th></tr></thead>" +
            "<tbody>" + rows + "</tbody>" +
          "</table>" +
        "</div>" +
        '<div class="legend-row"><span>P played · W won · D drawn · L lost · GD goal difference · Pts points</span></div>' +
      "</div>"
    );
  }

  function lastCompletedRound(tournament) {
    if (tournament.stage === "groups") {
      if (tournament.round === 0) return null;
      return { stage: "group", round: tournament.round - 1 };
    }
    if (tournament.stage === "knockout") {
      if (tournament.round === 0) return { stage: "group", round: 2 };
      return { stage: "sf", round: 0 };
    }
    return null;
  }

  function fixtureTitle(tournament, fixture) {
    if (fixture.stage === "group") return "Group " + fixture.group + " · Matchday " + (fixture.round + 1);
    return fixture.stage === "sf" ? "Semi-final" : "Final";
  }

  function renderResultRow(tournament, fixture) {
    const home = E.teamById(tournament, fixture.home);
    const away = E.teamById(tournament, fixture.away);
    let score = fixture.homeGoals + " – " + fixture.awayGoals;
    if (fixture.penalties) {
      score += ' <small>(' + fixture.penalties.home + "–" + fixture.penalties.away + " pens)</small>";
    }

    const lines = [];
    if (fixture.homeScorers && fixture.homeScorers.length) lines.push(home.short + ": " + fixture.homeScorers.join(", "));
    if (fixture.awayScorers && fixture.awayScorers.length) lines.push(away.short + ": " + fixture.awayScorers.join(", "));

    return (
      '<div class="result-row">' +
        '<span class="home-name">' + escapeHtml(home.name) + "</span>" +
        '<span class="result-score">' + score + "</span>" +
        '<span class="away-name">' + escapeHtml(away.name) + "</span>" +
        (lines.length ? '<span class="scorers-line">' + escapeHtml(lines.join(" · ")) + "</span>" : "") +
      "</div>"
    );
  }

  function renderLastResults(tournament) {
    const last = lastCompletedRound(tournament);
    if (!last) {
      return (
        '<div class="panel">' +
          '<div class="panel-head"><h3>Latest results</h3><span>Scores</span></div>' +
          '<div class="panel-body"><p class="empty-note">No matches played yet. Press play to kick off your cup campaign.</p></div>' +
        "</div>"
      );
    }

    const fixtures = E.roundFixtures(tournament, last.stage, last.round);
    let title = last.stage === "group" ? "Matchday " + (last.round + 1) + " results" : "Semi-final results";
    if (fixtures.length && fixtures[0].stage === "group") title += " · Group A & B";
    if (fixtures.length && fixtures[0].stage === "sf") title = "Semi-final results";

    return (
      '<div class="panel">' +
        '<div class="panel-head"><h3>Latest results</h3><span>' + title + "</span></div>" +
        '<div class="panel-body"><div class="results-list">' +
          fixtures.map(function (fixture) { return renderResultRow(tournament, fixture); }).join("") +
        "</div></div>" +
      "</div>"
    );
  }

  function renderSquadPanel(tournament) {
    const user = E.teamById(tournament, "YOU");
    const list = SLOTS.map(function (slot) {
      const player = rosterEntry(slot.id);
      if (!player) return "";
      return (
        "<li><span><b>" + slot.label + "</b>" + escapeHtml(player.name) + "</span>" +
        "<span>OVR " + player.rating + " · " + E.formatMoney(player.price) + "</span></li>"
      );
    }).join("");

    return (
      '<div class="panel">' +
        '<div class="panel-head"><h3>Your squad</h3><span>' + state.roster.length + " players</span></div>" +
        '<div class="panel-body">' +
          '<div class="squad-summary">' +
            "<div><span>OVR</span><strong>" + user.overall + "</strong></div>" +
            "<div><span>Attack</span><strong>" + user.attack.toFixed(1) + "</strong></div>" +
            "<div><span>Defence</span><strong>" + user.defence.toFixed(1) + "</strong></div>" +
            "<div><span>Spent</span><strong>" + (DATA.CUP_BUDGET - state.budget) + "</strong></div>" +
          "</div>" +
          '<ul class="squad-list">' + list + "</ul>" +
        "</div>" +
      "</div>"
    );
  }

  function renderCup() {
    const tournament = state.tournament;
    if (!tournament) {
      state.view = "draft";
      saveState();
      render();
      return;
    }

    cupContent.innerHTML =
      renderCupDugout(tournament) +
      '<div class="cup-hero">' +
        renderUpcomingCard(tournament) +
        '<div class="side-stack">' +
          renderSquadPanel(tournament) +
          renderLastResults(tournament) +
        "</div>" +
      "</div>" +
      '<div class="tables-grid">' +
        renderTable(tournament, "A") +
        renderTable(tournament, "B") +
      "</div>" +
      '<div class="panel">' +
        '<div class="panel-head"><h3>How the cup works</h3><span>Format</span></div>' +
        '<div class="panel-body"><p class="empty-note">Eight teams, two groups of four. You play three group matches; the top two in each group reach the semi-finals. Semi-finals and the final are single matches, with a penalty shoot-out if the score is level.</p></div>' +
      "</div>";
  }

  function playRound() {
    const tournament = state.tournament;
    if (!tournament || tournament.stage === "done") return;
    clearArmed();

    const result = E.playNextRound(tournament);
    saveState();

    if (result.finished) {
      state.view = "summary";
      saveState();
      render();
      scrollTop();
    } else {
      renderCup();
      let message = "Matchday " + tournament.round + " complete. Latest scores and tables are updated.";
      if (result.stageDone === "group stage") {
        message = "Group stage complete. You are through to the semi-finals!";
      } else if (result.stageDone === "semi-finals") {
        message = "Semi-finals complete. You are through to the final!";
      }
      showToast(message);
    }
  }

  /* ---------------------------------------------------------------
     Summary view
  --------------------------------------------------------------- */
  function renderPath(tournament) {
    const items = [];
    const userMatches = tournament.fixtures.filter(function (fixture) {
      return (fixture.home === "YOU" || fixture.away === "YOU") && fixture.played;
    }).sort(function (a, b) {
      if (a.stage === "group" && b.stage === "group") return a.round - b.round;
      return 0;
    });

    userMatches.forEach(function (fixture) {
      const home = E.teamById(tournament, fixture.home);
      const away = E.teamById(tournament, fixture.away);
      const winner = E.winnerOf(fixture);
      const userWon = winner === "YOU";
      let score = fixture.homeGoals + "–" + fixture.awayGoals;
      if (fixture.penalties) score += " (" + fixture.penalties.home + "–" + fixture.penalties.away + " pens)";
      const opponent = fixture.home === "YOU" ? away : home;

      let label = "Group";
      if (fixture.stage === "sf") label = "Semi-final";
      if (fixture.stage === "final") label = "Final";
      if (fixture.stage === "group") label = "MD" + (fixture.round + 1);

      let venue = fixture.home === "YOU" ? "vs" : "at";
      items.push(
        "<li>" +
          '<span class="path-tag">' + label + "</span>" +
          '<span class="path-detail">' + venue + " " + escapeHtml(opponent.name) +
            "<small>" + escapeHtml(home.short) + " " + score + " " + escapeHtml(away.short) + "</small>" +
          "</span>" +
          '<span class="path-outcome ' + (userWon ? "path-win" : "path-loss") + '">' + (userWon ? "Won" : "Lost") + "</span>" +
        "</li>"
      );
    });

    if (items.length === 0) {
      return '<p class="empty-note">No matches were played.</p>';
    }
    return '<ul class="path-list">' + items.join("") + "</ul>";
  }

  function renderTopScorers(tournament) {
    const list = Object.keys(tournament.topScorers || {})
      .map(function (key) { return tournament.topScorers[key]; })
      .sort(function (a, b) { return b.goals - a.goals || a.name.localeCompare(b.name); })
      .slice(0, 8);

    if (list.length === 0) {
      return '<p class="empty-note">No goals were scored in the tournament.</p>';
    }

    return (
      '<ul class="scorer-list">' +
        list.map(function (scorer, index) {
          return (
            "<li>" +
              '<span class="scorer-rank">' + (index + 1) + "</span>" +
              '<span><span class="scorer-name">' + escapeHtml(scorer.name) + '</span><span class="scorer-team">' + escapeHtml(scorer.team) + "</span></span>" +
              '<span class="scorer-goals">' + scorer.goals + "</span>" +
            "</li>"
          );
        }).join("") +
      "</ul>"
    );
  }

  function summaryHeadline(finish) {
    switch (finish) {
      case "Champion":
        return "Cup <span>winners.</span>";
      case "Runner-up":
        return "So close. <span>Runners-up.</span>";
      case "Semi-final":
        return "Out in the <span>semi-finals.</span>";
      case "Group stage":
        return "Out in the <span>group stage.</span>";
      default:
        return "The cup is <span>over.</span>";
    }
  }

  function summaryCopy(tournament) {
    const finish = tournament.userFinish || "Knockout stage";
    const champion = E.teamById(tournament, tournament.champion);
    if (finish === "Champion") {
      return "Your XI conquered the bracket. " + (champion ? "The trophy is staying with " + champion.name + "." : "") + " Try a new draft or run it back with the same squad.";
    }
    if (finish === "Runner-up") {
      return "A run all the way to the final ended one match short. " + (champion ? champion.name + " lifted the cup." : "") + " Draft a new side and go again.";
    }
    if (finish === "Semi-final") {
      return "You made the last four. " + (champion ? champion.name + " went on to win the cup." : "") + " A little more quality in the draft could be the difference.";
    }
    if (finish === "Group stage") {
      return "The group stage was close but not enough this time. " + (champion ? champion.name + " won the cup." : "") + " Rebuild your XI and try a different balance of stars and bargains.";
    }
    return (champion ? champion.name + " won the cup." : "The tournament is complete.");
  }

  function renderSummary() {
    const tournament = state.tournament;
    if (!tournament) {
      state.view = "draft";
      saveState();
      render();
      return;
    }

    const finish = tournament.userFinish || "Knockout stage";
    const user = E.teamById(tournament, "YOU");
    const champion = E.teamById(tournament, tournament.champion);
    const finalFixture = tournament.fixtures.find(function (fixture) { return fixture.stage === "final"; });

    let championLine = "";
    if (champion && finalFixture) {
      const other = finalFixture.home === champion.id ? E.teamById(tournament, finalFixture.away) : E.teamById(tournament, finalFixture.home);
      let score = finalFixture.home === champion.id
        ? finalFixture.homeGoals + "–" + finalFixture.awayGoals
        : finalFixture.awayGoals + "–" + finalFixture.homeGoals;
      if (finalFixture.penalties) {
        score += " (" + (finalFixture.home === champion.id ? finalFixture.penalties.home + "–" + finalFixture.penalties.away : finalFixture.penalties.away + "–" + finalFixture.penalties.home) + " pens)";
      }
      championLine = "Final: " + champion.name + " " + score + " " + other.name + ".";
    }

    summaryContent.innerHTML =
      '<div class="summary-hero">' +
        '<span class="round-chip">Cup Run · ' + escapeHtml(finish) + "</span>" +
        "<h1>" + summaryHeadline(finish) + "</h1>" +
        "<p>" + escapeHtml(summaryCopy(tournament)) + (championLine ? " " + escapeHtml(championLine) : "") + "</p>" +
        '<div class="summary-actions">' +
          '<button class="btn btn-lime" type="button" data-action="replay">Replay with this squad</button>' +
          '<button class="btn btn-light-outline" type="button" data-action="new-draft">Start a new draft</button>' +
          '<a class="btn btn-light-outline" href="index.html">Back to hub</a>' +
        "</div>" +
      "</div>" +
      '<div class="summary-grid">' +
        '<div class="panel">' +
          '<div class="panel-head"><h2>Your run</h2><span>' + state.roster.length + " players · OVR " + user.overall + "</span></div>" +
          '<div class="panel-body">' + renderPath(tournament) + "</div>" +
        "</div>" +
        '<div class="side-stack">' +
          '<div class="panel">' +
            '<div class="panel-head"><h3>Top scorers</h3><span>Tournament</span></div>' +
            '<div class="panel-body">' + renderTopScorers(tournament) + "</div>" +
          "</div>" +
          '<div class="panel">' +
            '<div class="panel-head"><h3>Final squad</h3><span>' + E.formatMoney(DATA.CUP_BUDGET - state.budget) + " spent</span></div>" +
            '<div class="panel-body"><ul class="squad-list">' +
              SLOTS.map(function (slot) {
                const player = rosterEntry(slot.id);
                return player ? "<li><span><b>" + slot.label + "</b>" + escapeHtml(player.name) + "</span><span>OVR " + player.rating + "</span></li>" : "";
              }).join("") +
            "</ul></div>" +
          "</div>" +
        "</div>" +
      "</div>";
  }

  function replayWithSquad() {
    if (!state.tournament || state.roster.length !== SLOTS.length) return;
    clearArmed();
    state.tournament = buildTournament();
    state.view = "cup";
    saveState();
    render();
    scrollTop();
    showToast("New cup, same squad. Let's go again!");
  }

  function newDraft() {
    clearArmed();
    E.remove(STORAGE_KEY);
    state = freshState();
    selectedSlot = firstEmptySlot();
    saveState();
    render();
    scrollTop();
    showToast("Fresh budget, fresh squad. Draft your new XI.");
  }

  function abandonRun() {
    clearArmed();
    E.remove(STORAGE_KEY);
    state = freshState();
    selectedSlot = firstEmptySlot();
    saveState();
    render();
    scrollTop();
    showToast("Cup run abandoned. Your full budget is back.");
  }

  /* ---------------------------------------------------------------
     Views and events
  --------------------------------------------------------------- */
  function render() {
    draftView.classList.toggle("is-active", state.view === "draft");
    cupView.classList.toggle("is-active", state.view === "cup");
    summaryView.classList.toggle("is-active", state.view === "summary");

    if (state.view === "draft") renderDraft();
    else if (state.view === "cup") renderCup();
    else renderSummary();
  }

  main.addEventListener("click", function (event) {
    const target = event.target.closest("[data-action]");
    if (!target || target.disabled) return;
    const action = target.dataset.action;

    if (action === "slot") {
      const next = target.dataset.slot;
      selectedSlot = selectedSlot === next ? null : next;
      renderDraft();
    } else if (action === "next-slot") {
      selectedSlot = firstEmptySlot();
      renderDraft();
    } else if (action === "pick") {
      pickPlayer(target.dataset.slot, target.dataset.name);
    } else if (action === "remove") {
      removePlayer(target.dataset.slot);
    } else if (action === "undo") {
      undoLastPick();
    } else if (action === "reset") {
      if (armed.action === "reset") {
        resetSquad("Squad reset. Your full budget is back.");
      } else {
        armAction("reset", "Tap “Confirm reset” again to clear your whole squad.");
        renderDraft();
      }
    } else if (action === "start-cup") {
      startCup();
    } else if (action === "play-round") {
      playRound();
    } else if (action === "abandon") {
      if (armed.action === "abandon") {
        abandonRun();
      } else {
        armAction("abandon", "Tap “Confirm abandon” again to throw away this cup run.");
        renderCup();
      }
    } else if (action === "replay") {
      replayWithSquad();
    } else if (action === "new-draft") {
      newDraft();
    }
  });

  /* ---------------------------------------------------------------
     Start
  --------------------------------------------------------------- */
  state = loadState();
  if (state.view === "summary" && (!state.tournament || state.tournament.stage !== "done")) {
    state.view = "draft";
  }
  if (state.view === "cup" && !currentUpcomingFixture(state.tournament)) {
    state.view = "summary";
  }
  selectedSlot = firstEmptySlot();
  saveState();
  render();
})();
