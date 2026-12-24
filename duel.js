(function () {
  "use strict";

  const DATA = window.FANTASY_DATA;
  const E = window.FantasyEngine;
  const POOL = DATA.PLAYERS;
  const FORMATION = DATA.DUEL_FORMATION;
  const SLOTS = FORMATION.slots;
  const ROUNDS = SLOTS.length;
  const STORAGE_KEY = "duel.v1";
  const TEAM_NAME = "Your Five";

  /*
    Each style moves attack up and defence down by the same amount, so no style
    is "stronger" on paper. What changes is how open the match is: an open game
    has more goals and more random swings, a tight game has fewer goals and makes
    a draw (and a penalty shoot-out) more likely.
  */
  const STYLES = {
    balanced: {
      label: "Balanced",
      attack: 0,
      defence: 0,
      note: "No changes to your ratings. A normal, even game."
    },
    attack: {
      label: "All-out attack",
      attack: 4.5,
      defence: -4.5,
      note: "Attack +4.5, defence −4.5. More chances at both ends: higher-scoring and more unpredictable. A good gamble when your five is the underdog."
    },
    counter: {
      label: "Counter attack",
      attack: -1.5,
      defence: 1.5,
      note: "Attack −1.5, defence +1.5. A tighter game with fewer clear chances for either side."
    },
    park: {
      label: "Park the bus",
      attack: -5,
      defence: 5,
      note: "Attack −5, defence +5. Very few chances for either team, so a draw — and a penalty shoot-out — becomes much more likely."
    }
  };
  const STYLE_ORDER = ["balanced", "attack", "counter", "park"];

  const main = document.querySelector(".game-main");
  const draftView = document.getElementById("draftView");
  const matchView = document.getElementById("matchView");
  const resultView = document.getElementById("resultView");
  const duelDugout = document.getElementById("duelDugout");
  const duelBanner = document.getElementById("duelBanner");
  const userSide = document.getElementById("userSide");
  const aiSide = document.getElementById("aiSide");
  const duelScout = document.getElementById("duelScout");
  const matchContent = document.getElementById("matchContent");
  const resultContent = document.getElementById("resultContent");
  const toastEl = document.getElementById("toast");

  let state;
  let lastPickRound = -1;
  let toastTimer = null;
  const armed = { action: null, timer: null };

  /* ---------------------------------------------------------------
     Small helpers
  --------------------------------------------------------------- */
  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function round1(value) {
    return Math.round(value * 10) / 10;
  }

  function slotById(id) {
    return SLOTS.find(function (slot) { return slot.id === id; });
  }

  function rosterBySlot(roster) {
    const map = {};
    roster.forEach(function (player) { map[player.slot] = player; });
    return map;
  }

  function totalPrice(roster) {
    return roster.reduce(function (sum, player) { return sum + player.price; }, 0);
  }

  function userBudget() {
    return DATA.DUEL_BUDGET - totalPrice(state.userRoster);
  }

  function aiBudget() {
    return DATA.DUEL_BUDGET - totalPrice(state.aiRoster);
  }

  function usedSet() {
    const used = new Set();
    state.userRoster.forEach(function (player) { used.add(player.name); });
    state.aiRoster.forEach(function (player) { used.add(player.name); });
    return used;
  }

  function poolSize() {
    return Object.keys(POOL).reduce(function (sum, key) { return sum + POOL[key].length; }, 0);
  }

  function rivalTemplate() {
    return DATA.AI_TEAMS.find(function (team) { return team.id === state.rivalId; }) || DATA.AI_TEAMS[0];
  }

  function freshState() {
    const rival = E.shuffle(DATA.AI_TEAMS)[0];
    return {
      version: 1,
      phase: "draft",
      rivalId: rival.id,
      userRoster: [],
      aiRoster: [],
      tactics: { focal: null, style: "balanced" },
      result: null
    };
  }

  function cleanRoster(rawRoster, takenNames) {
    const clean = [];
    SLOTS.forEach(function (slot) {
      const entry = (Array.isArray(rawRoster) ? rawRoster : []).find(function (item) {
        return item && item.slot === slot.id;
      });
      if (!entry) return;
      const player = (POOL[slot.position] || []).find(function (item) { return item.name === entry.name; });
      if (!player || takenNames.has(player.name)) return;
      takenNames.add(player.name);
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

    const taken = new Set();
    const userRoster = cleanRoster(raw.userRoster, taken);
    const aiRoster = cleanRoster(raw.aiRoster, taken);

    /* Every round adds one pick to each side, so the rosters must match in length. */
    if (userRoster.length !== aiRoster.length) return freshState();

    const complete = userRoster.length === ROUNDS;
    let phase = ["draft", "match", "result"].indexOf(raw.phase) !== -1 ? raw.phase : "draft";
    if (!complete && phase !== "draft") phase = "draft";
    if (complete && phase === "draft") phase = "match";
    if (phase === "result" && !(raw.result && typeof raw.result === "object")) phase = complete ? "match" : "draft";

    const rivalValid = DATA.AI_TEAMS.some(function (team) { return team.id === raw.rivalId; });
    const rawTactics = raw.tactics && typeof raw.tactics === "object" ? raw.tactics : {};
    const focal = complete && (rawTactics.focal === "ST" || rawTactics.focal === "LW") ? rawTactics.focal : null;
    const style = STYLES[rawTactics.style] ? rawTactics.style : "balanced";

    return {
      version: 1,
      phase: phase,
      rivalId: rivalValid ? raw.rivalId : freshState().rivalId,
      userRoster: userRoster,
      aiRoster: aiRoster,
      tactics: { focal: focal, style: style },
      result: phase === "result" ? raw.result : null
    };
  }

  function saveState() {
    E.save(STORAGE_KEY, state);
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove("is-visible");
    }, 3000);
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
      render();
    }, 3500);
    showToast(message);
  }

  /* ---------------------------------------------------------------
     Draft view
  --------------------------------------------------------------- */
  function slotHtml(player, slot, options) {
    const fresh = options.freshSlot === slot.id ? " is-fresh" : "";
    if (player) {
      const label = escapeHtml(player.name) + ", rating " + player.rating + ", " + slot.label + ", " + E.formatMoney(player.price);
      const inner =
        '<span class="slot-name">' + escapeHtml(player.name) + "</span>" +
        '<span class="slot-meta"><span class="slot-rating">' + player.rating + "</span><span>" + slot.label + "</span></span>" +
        (options.side === "user" ? '<span class="slot-x" aria-hidden="true">×</span>' : "");

      if (options.side === "ai") {
        return '<div class="slot is-filled' + fresh + '" title="' + label + '">' + inner + "</div>";
      }
      return (
        '<button class="slot is-filled' + fresh + '" type="button" data-action="locked" aria-label="' +
        label + '. Signed. Use Undo round to change your last pick.">' + inner + "</button>"
      );
    }

    const active = options.activeSlot === slot.id ? " is-selected" : "";
    const inner = "<span>" + slot.label + '</span><span class="slot-role">' + slot.role + "</span>";

    if (options.side === "ai") {
      return '<div class="slot' + active + '" aria-hidden="true">' + inner + "</div>";
    }
    return (
      '<div class="slot' + active + '" aria-label="' + slot.label + ", " + slot.role + ' position, empty">' + inner + "</div>"
    );
  }

  function renderPitchCard(roster, options) {
    const bySlot = rosterBySlot(roster);
    const rows = FORMATION.rows.map(function (slotIds) {
      const cells = slotIds.map(function (slotId) {
        return slotHtml(bySlot[slotId], slotById(slotId), options);
      }).join("");
      return '<div class="pitch-row">' + cells + "</div>";
    }).join("");

    return (
      '<div class="pitch-card">' +
        '<div class="pitch-top"><strong>' + escapeHtml(options.title) + "</strong><span>" + escapeHtml(options.note) + "</span></div>" +
        '<div class="pitch" role="group" aria-label="' + escapeHtml(options.aria) + '">' +
          '<span class="pitch-box pitch-box-top" aria-hidden="true"></span>' +
          '<span class="pitch-box pitch-box-bottom" aria-hidden="true"></span>' +
          rows +
        "</div>" +
      "</div>"
    );
  }

  function renderDuelDugout() {
    const rival = rivalTemplate();
    const round = state.userRoster.length;
    const budget = userBudget();
    const pct = E.clamp((budget / DATA.DUEL_BUDGET) * 100, 0, 100);
    const isArmed = armed.action === "new-draft";
    const current = SLOTS[Math.min(round, ROUNDS - 1)];

    duelDugout.innerHTML =
      '<div class="dugout">' +
        "<div>" +
          '<span class="dugout-kicker">Draft Duel · Round ' + Math.min(round + 1, ROUNDS) + " of " + ROUNDS + "</span>" +
          "<h1>Win the draft</h1>" +
          "<p>You pick first every round, then " + escapeHtml(rival.name) + " take the best player left for the same position. " +
            (round < ROUNDS
              ? "Next up: " + current.label + " (" + current.role.toLowerCase() + ")."
              : "Both fives are complete.") +
          "</p>" +
        "</div>" +
        '<div class="dugout-stats">' +
          '<div class="stat-block budget-block">' +
            '<span class="stat-label">Your budget left</span>' +
            '<span class="stat-value">' + E.formatMoney(budget) + "</span>" +
            '<div class="budget-bar" aria-hidden="true"><span style="width: ' + pct.toFixed(1) + '%"></span></div>' +
          "</div>" +
          '<div class="stat-block"><span class="stat-label">Your picks</span><span class="stat-value">' + round + "<small>/" + ROUNDS + "</small></span></div>" +
          '<div class="stat-block"><span class="stat-label">Rival budget left</span><span class="stat-value">' + E.formatMoney(aiBudget()) + "</span></div>" +
          '<div class="dugout-actions">' +
            '<button class="btn btn-sm btn-outline" type="button" data-action="undo-round"' + (round ? "" : " disabled") + ">Undo round</button>" +
            '<button class="btn btn-sm ' + (isArmed ? "btn-red" : "btn-outline") + '" type="button" data-action="new-draft"' + (round ? "" : " disabled") + ">" +
              (isArmed ? "Confirm new draft" : "Reset draft") +
            "</button>" +
          "</div>" +
        "</div>" +
      "</div>";
  }

  function renderBanner() {
    const rival = rivalTemplate();
    const round = state.userRoster.length;
    const slot = SLOTS[round];

    if (!slot) {
      duelBanner.innerHTML =
        "<p><strong>Draft complete</strong> Both fives are locked in. Set your tactics and kick off.</p>" +
        '<span class="versus-pill">YOU vs ' + escapeHtml(rival.short) + "</span>";
      return;
    }

    duelBanner.innerHTML =
      "<p><strong>Round " + (round + 1) + " of " + ROUNDS + " · " + slot.label + " (" + slot.role + ")</strong> " +
        "Pick from the scout board below. " + escapeHtml(rival.name) + " answer straight away for the same position.</p>" +
      '<span class="versus-pill">YOU vs ' + escapeHtml(rival.short) + "</span>";
  }

  function offerHtml(slot, option) {
    return (
      '<button class="offer" type="button" data-action="pick" data-slot="' + slot.id + '" data-name="' + escapeHtml(option.name) + '"' +
      (option.canPick ? "" : " disabled") +
      ' aria-label="' + escapeHtml(option.name) + ", rating " + option.rating + ", " + E.formatMoney(option.price) +
      (option.canPick ? ". Sign player." : ". " + option.reason + ".") + '">' +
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

  function renderScout() {
    const rival = rivalTemplate();
    const round = state.userRoster.length;
    const slot = SLOTS[round];
    if (!slot) return;

    const used = usedSet();
    const options = E.getDraftOptions(slot, state.userRoster, SLOTS, POOL, userBudget(), Array.from(used));
    const hasBlocked = options.some(function (option) { return !option.canPick; });

    const track =
      '<ol class="round-track" aria-label="Draft rounds">' +
        SLOTS.map(function (item, index) {
          const cls = index < round ? "is-done" : index === round ? "is-current" : "";
          return (
            '<li class="' + cls + '"' + (index === round ? ' aria-current="step"' : "") + ">" +
              "R" + (index + 1) + " " + item.label + (index < round ? " ✓" : "") +
            "</li>"
          );
        }).join("") +
      "</ol>";

    const budgetRow =
      '<div class="duel-budget-row">' +
        "<span>Your budget <strong>" + E.formatMoney(userBudget()) + "</strong></span>" +
        "<span>Players left in the pool <strong>" + (poolSize() - used.size) + "</strong></span>" +
        "<span>Rival's budget <strong>" + E.formatMoney(aiBudget()) + "</strong></span>" +
      "</div>";

    duelScout.innerHTML =
      '<div class="board-head">' +
        "<div>" +
          "<h2>Scout · " + slot.label + "</h2>" +
          "<p>Every available " + slot.role.toLowerCase() + " (" + slot.position + ") is listed once. Take one, then " +
            escapeHtml(rival.short) + " pick from what is left.</p>" +
        "</div>" +
        '<span class="board-tag">Pick ' + (round + 1) + " of " + ROUNDS + "</span>" +
      "</div>" +
      '<div class="board-body">' +
        track +
        budgetRow +
        (options.length
          ? '<div class="duel-options">' + options.map(function (option) { return offerHtml(slot, option); }).join("") + "</div>"
          : '<p class="empty-note">No players are left for this position. Undo the last round or reset the draft.</p>') +
        '<p class="board-hint" style="margin-top: 12px;">' +
          (hasBlocked
            ? "<strong>Greyed-out players</strong> would leave you too little money to fill the positions still to come safely."
            : "Highest rating appears first. Remember: whatever you leave behind, your rival can take.") +
        "</p>" +
      "</div>";
  }

  function renderDraft() {
    const rival = rivalTemplate();
    const round = state.userRoster.length;
    const current = SLOTS[round] || null;

    renderDuelDugout();
    renderBanner();

    userSide.innerHTML = renderPitchCard(state.userRoster, {
      title: "Your five · " + FORMATION.name,
      note: state.userRoster.length + " of " + ROUNDS + " signed",
      aria: "Your formation",
      side: "user",
      activeSlot: current ? current.id : null,
      freshSlot: lastPickRound === round - 1 && round > 0 ? SLOTS[round - 1].id : null
    });

    aiSide.innerHTML = renderPitchCard(state.aiRoster, {
      title: rival.name,
      note: state.aiRoster.length + " of " + ROUNDS + " picked",
      aria: rival.name + " formation",
      side: "ai",
      activeSlot: current ? current.id : null,
      freshSlot: lastPickRound === round - 1 && round > 0 ? SLOTS[round - 1].id : null
    });

    renderScout();
  }

  function makeEntry(slot, player) {
    return {
      slot: slot.id,
      position: slot.position,
      name: player.name,
      rating: player.rating,
      price: player.price
    };
  }

  function pickPlayer(slotId, name) {
    if (state.phase !== "draft") return;
    const round = state.userRoster.length;
    const slot = SLOTS[round];
    if (!slot || slot.id !== slotId) return;

    const rival = rivalTemplate();
    const used = usedSet();
    if (used.has(name)) return;

    const options = E.getDraftOptions(slot, state.userRoster, SLOTS, POOL, userBudget(), Array.from(used));
    const option = options.find(function (item) { return item.name === name; });
    if (!option) return;
    if (!option.canPick) {
      showToast(option.name + " would leave too little budget to finish your five safely.");
      return;
    }

    const player = (POOL[slot.position] || []).find(function (item) { return item.name === name; });
    if (!player) return;

    clearArmed();
    state.userRoster.push(makeEntry(slot, player));
    used.add(player.name);

    /* The rival answers immediately for the same position, from what is left. */
    const aiChoice = E.aiPickForSlot(slot, state.aiRoster, SLOTS, POOL, aiBudget(), Array.from(used));
    let aiPlayer = null;
    if (aiChoice) {
      aiPlayer = (POOL[slot.position] || []).find(function (item) { return item.name === aiChoice.name; });
      if (aiPlayer) state.aiRoster.push(makeEntry(slot, aiPlayer));
    }

    lastPickRound = round;

    if (state.userRoster.length === ROUNDS) {
      state.phase = "match";
      if (state.tactics.focal !== "ST" && state.tactics.focal !== "LW") state.tactics.focal = null;
      saveState();
      render();
      scrollTop();
      showToast("Both fives are complete. Pick your focal forward and style, then kick off.");
      return;
    }

    saveState();
    render();
    showToast(
      "You sign " + player.name + " (" + E.formatMoney(player.price) + "). " +
      (aiPlayer
        ? rival.short + " answer with " + aiPlayer.name + " (" + E.formatMoney(aiPlayer.price) + ")."
        : "") +
      " " + E.formatMoney(userBudget()) + " left."
    );
  }

  function undoRound() {
    if (state.phase !== "draft" || state.userRoster.length === 0) return;
    clearArmed();
    const userPick = state.userRoster.pop();
    const aiPick = state.aiRoster.pop();
    lastPickRound = -1;
    saveState();
    render();
    showToast(
      "Round undone. " + userPick.name +
      (aiPick ? " and " + aiPick.name + " are" : " is") +
      " back in the pool."
    );
  }

  function startNewDraft(message) {
    clearArmed();
    E.remove(STORAGE_KEY);
    state = freshState();
    lastPickRound = -1;
    saveState();
    render();
    scrollTop();
    showToast(message || "Fresh draft, new rival. You pick first.");
  }

  /* ---------------------------------------------------------------
     Team building and tactics
  --------------------------------------------------------------- */
  function baseTeam(roster, focalSlot) {
    const bySlot = rosterBySlot(roster);
    const focal = bySlot[focalSlot];
    const other = bySlot[focalSlot === "ST" ? "LW" : "ST"];

    const attack = round1(focal.rating * 0.56 + other.rating * 0.26 + bySlot.CM.rating * 0.18);
    const defence = round1(bySlot.CB.rating * 0.7 + bySlot.GK.rating * 0.3);
    const overall = Math.round(roster.reduce(function (sum, player) { return sum + player.rating; }, 0) / roster.length);

    return {
      overall: overall,
      attack: attack,
      defence: defence
    };
  }

  function buildTeam(roster, focalSlot, styleKey, options) {
    const bySlot = rosterBySlot(roster);
    const focal = bySlot[focalSlot];
    const other = bySlot[focalSlot === "ST" ? "LW" : "ST"];
    const style = STYLES[styleKey] || STYLES.balanced;
    const base = baseTeam(roster, focalSlot);

    const team = E.createUserTeam(roster, options.name, "duel");
    team.id = options.id;
    team.short = options.short;
    team.color = options.color;
    team.isUser = !!options.isUser;
    team.overall = base.overall;
    team.attack = round1(base.attack + style.attack);
    team.defence = round1(base.defence + style.defence);

    /* The focal forward leads the line: most moves finish with him. */
    team.scorers = [
      { name: focal.name, weight: 6.2 },
      { name: other.name, weight: 2.6 },
      { name: bySlot.CM.name, weight: 1.8 },
      { name: bySlot.CB.name, weight: 0.45 },
      { name: bySlot.GK.name, weight: 0.04 }
    ];
    return team;
  }

  function aiFocalSlot(roster) {
    const bySlot = rosterBySlot(roster);
    return bySlot.ST.rating >= bySlot.LW.rating ? "ST" : "LW";
  }

  function ratingGap(aiRoster, userRoster) {
    const userAvg = userRoster.reduce(function (sum, player) { return sum + player.rating; }, 0) / userRoster.length;
    const aiAvg = aiRoster.reduce(function (sum, player) { return sum + player.rating; }, 0) / aiRoster.length;
    return aiAvg - userAvg;
  }

  function chooseAiStyle(gap) {
    if (gap <= -2) return "attack";
    if (gap >= 2) return "counter";
    return "balanced";
  }

  function styleLabel(key) {
    return (STYLES[key] || STYLES.balanced).label;
  }

  function crestHtml(team) {
    return '<div class="team-crest" style="background: ' + team.color + '">' + escapeHtml(team.short) + "</div>";
  }

  function squadListHtml(roster, focalSlot) {
    return (
      '<ul class="squad-list">' +
        SLOTS.map(function (slot) {
          const player = rosterBySlot(roster)[slot.id];
          if (!player) return "";
          const star = focalSlot === slot.id ? " · ★ focal" : "";
          return (
            "<li><span><b>" + slot.label + "</b>" + escapeHtml(player.name) + "</span>" +
            "<span>OVR " + player.rating + " · " + E.formatMoney(player.price) + star + "</span></li>"
          );
        }).join("") +
      "</ul>"
    );
  }

  function squadSummaryHtml(team, spend) {
    return (
      '<div class="squad-summary">' +
        "<div><span>OVR</span><strong>" + team.overall + "</strong></div>" +
        "<div><span>Attack</span><strong>" + team.attack + "</strong></div>" +
        "<div><span>Defence</span><strong>" + team.defence + "</strong></div>" +
        "<div><span>Spent</span><strong>" + spend + "</strong></div>" +
      "</div>"
    );
  }

  function forecastWithStyle(focalSlot, styleKey) {
    const base = baseTeam(state.userRoster, focalSlot);
    const style = STYLES[styleKey] || STYLES.balanced;
    return {
      attack: round1(base.attack + style.attack),
      defence: round1(base.defence + style.defence)
    };
  }

  /* ---------------------------------------------------------------
     Match view (tactics and kick-off)
  --------------------------------------------------------------- */
  function renderMatchDugout() {
    const rival = rivalTemplate();
    const isArmed = armed.action === "new-draft";
    const overall = Math.round(
      state.userRoster.reduce(function (sum, player) { return sum + player.rating; }, 0) / state.userRoster.length
    );

    return (
      '<div class="duel-head">' +
        '<div class="dugout">' +
          "<div>" +
            '<span class="dugout-kicker">Draft Duel · Kick-off</span>' +
            "<h1>Set your tactics</h1>" +
            "<p>Both fives are locked in. Choose the forward your attack is built around and how your team plays, then kick off against " +
              escapeHtml(rival.name) + ".</p>" +
          "</div>" +
          '<div class="dugout-stats">' +
            '<div class="stat-block"><span class="stat-label">Team rating</span><span class="stat-value">' + overall + "</span></div>" +
            '<div class="stat-block"><span class="stat-label">Spent</span><span class="stat-value">' + E.formatMoney(totalPrice(state.userRoster)) + "</span></div>" +
            '<div class="stat-block"><span class="stat-label">Left over</span><span class="stat-value">' + E.formatMoney(userBudget()) + "</span></div>" +
            '<div class="dugout-actions">' +
              '<button class="btn btn-sm ' + (isArmed ? "btn-red" : "btn-outline") + '" type="button" data-action="new-draft">' +
                (isArmed ? "Confirm new draft" : "Start new draft") +
              "</button>" +
            "</div>" +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  function renderMatchPreview() {
    const rival = rivalTemplate();
    const rivalFive = E.createAiSquadTeam(state.aiRoster, rival);
    const userFocal = state.tactics.focal || "ST";
    const styleKey = state.tactics.style;
    const userForecast = forecastWithStyle(userFocal, styleKey);
    const aiBase = baseTeam(state.aiRoster, aiFocalSlot(state.aiRoster));
    const overall = Math.round(
      state.userRoster.reduce(function (sum, player) { return sum + player.rating; }, 0) / state.userRoster.length
    );

    return (
      '<div class="duel-match-card">' +
        '<div class="matchday-top">' +
          '<span class="round-chip">Kick-off next</span>' +
          "<span>One match · Neutral ground</span>" +
        "</div>" +
        '<div class="scoreline-big">' +
          '<div class="team-side is-user">' +
            crestHtml({ short: "YOU", color: "#d8ff4f" }) +
            '<span class="team-name-big">' + escapeHtml(TEAM_NAME) + "</span>" +
            '<span class="team-rating">OVR ' + overall + " · ATK " + userForecast.attack + " · DEF " + userForecast.defence + "</span>" +
          "</div>" +
          '<div class="score-middle">' +
            '<span class="score-big vs">VS</span>' +
            '<span class="score-note">90 minutes</span>' +
          "</div>" +
          '<div class="team-side away">' +
            crestHtml(rivalFive) +
            '<span class="team-name-big">' + escapeHtml(rival.name) + "</span>" +
            '<span class="team-rating">OVR ' + aiBase.overall + " · ATK " + round1(aiBase.attack) + " · DEF " + round1(aiBase.defence) + "</span>" +
          "</div>" +
        "</div>" +
        '<div class="match-report">Your ratings update live as you choose below. The rival picks a style to suit their five. ' +
          "If the score is level after 90 minutes, a penalty shoot-out decides the duel.</div>" +
      "</div>"
    );
  }

  function renderTacticsPanel() {
    const bySlot = rosterBySlot(state.userRoster);
    const focal = state.tactics.focal;
    const styleKey = state.tactics.style;
    const style = STYLES[styleKey] || STYLES.balanced;

    const focalButtons = ["ST", "LW"].map(function (slotId) {
      const player = bySlot[slotId];
      const active = focal === slotId;
      return (
        '<button class="tactic-btn' + (active ? " is-active" : "") + '" type="button" data-action="focal" data-slot="' + slotId + '" aria-pressed="' + active + '">' +
          escapeHtml(player.name) + " · " + slotId + " · " + player.rating +
        "</button>"
      );
    }).join("");

    let focalNote;
    if (focal) {
      const chosen = bySlot[focal];
      const otherSlot = focal === "ST" ? "LW" : "ST";
      const preview = baseTeam(state.userRoster, focal);
      focalNote = "<strong>" + escapeHtml(chosen.name) + "</strong> is your focal forward: he gets the biggest share of your attack and most of the shots, while " +
        escapeHtml(bySlot[otherSlot].name) + " plays off him. Base attack <strong>" + preview.attack + "</strong>. Picking the higher-rated forward gives you the stronger attack.";
    } else {
      focalNote = "Choose one of your two forwards. The focal forward carries your attack and takes most of the chances, so the choice changes your attack rating.";
    }

    const styleButtons = STYLE_ORDER.map(function (key) {
      const active = styleKey === key;
      return (
        '<button class="tactic-btn' + (active ? " is-active" : "") + '" type="button" data-action="style" data-style="' + key + '" aria-pressed="' + active + '">' +
          STYLES[key].label +
        "</button>"
      );
    }).join("");

    let styleNote = "<strong>" + style.label + ":</strong> " + style.note;
    if (focal) {
      const base = baseTeam(state.userRoster, focal);
      const after = forecastWithStyle(focal, styleKey);
      styleNote += " Your five right now: attack " + base.attack + " → <strong>" + after.attack + "</strong>, defence " + base.defence + " → <strong>" + after.defence + "</strong>.";
    }

    return (
      '<div class="panel">' +
        '<div class="panel-head"><h2>Your tactics</h2><span>' + (focal ? "Ready to kick off" : "1 thing left to pick") + "</span></div>" +
        '<div class="panel-body">' +
          '<div class="duel-tactics">' +
            '<div class="tactic-group">' +
              "<h3>1 · Focal forward</h3>" +
              '<div class="tactic-row" role="group" aria-label="Focal forward">' + focalButtons + "</div>" +
              '<p class="tactic-note">' + focalNote + "</p>" +
            "</div>" +
            '<div class="tactic-group">' +
              "<h3>2 · Team style</h3>" +
              '<div class="tactic-row" role="group" aria-label="Team style">' + styleButtons + "</div>" +
              '<p class="tactic-note">' + styleNote + "</p>" +
            "</div>" +
            '<button class="btn btn-lime btn-wide" type="button" data-action="kickoff"' + (focal ? "" : " disabled") + ">" +
              (focal ? "Kick off" : "Pick a focal forward to kick off") +
            "</button>" +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  function renderTaleOfTheTape() {
    const rival = rivalTemplate();
    const rivalFive = E.createAiSquadTeam(state.aiRoster, rival);
    const userFocal = state.tactics.focal || "ST";
    const userBase = baseTeam(state.userRoster, userFocal);
    const aiBase = baseTeam(state.aiRoster, aiFocalSlot(state.aiRoster));

    return (
      '<div class="summary-grid">' +
        '<div class="panel">' +
          '<div class="panel-head"><h2>Tale of the tape</h2><span>Before tactics</span></div>' +
          '<div class="panel-body">' +
            '<div class="duel-budget-row">' +
              "<span>Your five <strong>OVR " + userBase.overall + " · ATK " + userBase.attack + " · DEF " + userBase.defence + "</strong></span>" +
              "<span>" + escapeHtml(rival.short) + " <strong>OVR " + aiBase.overall + " · ATK " + round1(aiBase.attack) + " · DEF " + round1(aiBase.defence) + "</strong></span>" +
            "</div>" +
            '<h3 class="panel-subhead">Your five</h3>' +
            squadListHtml(state.userRoster, state.tactics.focal) +
          "</div>" +
        "</div>" +
        '<div class="panel">' +
          '<div class="panel-head"><h3>' + escapeHtml(rival.name) + "</h3><span>" + E.formatMoney(totalPrice(state.aiRoster)) + " spent</span></div>" +
          '<div class="panel-body">' +
            '<div class="duel-budget-row">' +
              "<span>Rival's focal forward <strong>" + escapeHtml(rosterBySlot(state.aiRoster)[aiFocalSlot(state.aiRoster)].name) + "</strong></span>" +
            "</div>" +
            squadListHtml(state.aiRoster, aiFocalSlot(state.aiRoster)) +
            '<p class="board-hint" style="margin-top: 12px;">The rival\'s style and the final ratings are revealed at kick-off. ' +
              "They will gamble if they are the underdog and tighten up if they are favourites.</p>" +
          "</div>" +
        "</div>" +
      "</div>"
    );
  }

  function renderMatch() {
    matchContent.innerHTML =
      renderMatchDugout() +
      renderMatchPreview() +
      '<div class="tactics-wrap">' + renderTacticsPanel() + "</div>" +
      renderTaleOfTheTape();
  }

  /* ---------------------------------------------------------------
     Kick-off and simulation
  --------------------------------------------------------------- */
  function buildUserTeam() {
    return buildTeam(state.userRoster, state.tactics.focal, state.tactics.style, {
      id: "YOU",
      name: TEAM_NAME,
      short: "YOU",
      color: "#d8ff4f",
      isUser: true
    });
  }

  function buildRivalTeam(focalSlot, styleKey) {
    const rival = rivalTemplate();
    return buildTeam(state.aiRoster, focalSlot, styleKey, {
      id: rival.id,
      name: rival.name,
      short: rival.short,
      color: rival.color,
      isUser: false
    });
  }

  function randomMinute(usedMinutes, min, max) {
    let minute = min + Math.floor(Math.random() * (max - min + 1));
    let guard = 0;
    while (usedMinutes.has(minute) && guard < 60) {
      minute = min + Math.floor(Math.random() * (max - min + 1));
      guard += 1;
    }
    usedMinutes.add(minute);
    return minute;
  }

  function buildEvents(userTeam, rivalTeam, result, focalSlot, aiFocal) {
    const usedMinutes = new Set();
    const events = [];
    const bySlot = rosterBySlot(state.userRoster);
    const aiBySlot = rosterBySlot(state.aiRoster);
    const userFocal = bySlot[focalSlot];
    const userOther = bySlot[focalSlot === "ST" ? "LW" : "ST"];
    const aiFocalPlayer = aiBySlot[aiFocal];
    const aiOther = aiBySlot[aiFocal === "ST" ? "LW" : "ST"];

    result.homeScorers.forEach(function (name) {
      events.push({
        minute: randomMinute(usedMinutes, 2, 90),
        cls: "is-goal is-user-goal",
        text: "GOAL! " + name + " scores for " + TEAM_NAME + "."
      });
    });
    result.awayScorers.forEach(function (name) {
      events.push({
        minute: randomMinute(usedMinutes, 2, 90),
        cls: "is-goal is-ai-goal",
        text: "GOAL! " + name + " scores for " + rivalTeam.name + "."
      });
    });

    /* A couple of near misses so the log reads like a match, not just a score. */
    const userChanceTemplates = [
      function () { return userFocal.name + " turns his marker and forces a fingertip save from " + aiBySlot.GK.name + "."; },
      function () { return userOther.name + " cuts inside and curls one inches past the far post."; },
      function () { return bySlot.CM.name + " tries his luck from distance and rattles the crossbar."; }
    ];
    const aiChanceTemplates = [
      function () { return aiFocalPlayer.name + " breaks in behind but " + bySlot.GK.name + " stands tall."; },
      function () { return aiOther.name + " shoots low and " + bySlot.CB.name + " blocks it on the line."; },
      function () { return aiBySlot.CM.name + " fires just over from the edge of the box."; }
    ];

    const userChance = userChanceTemplates[Math.floor(Math.random() * userChanceTemplates.length)];
    const aiChance = aiChanceTemplates[Math.floor(Math.random() * aiChanceTemplates.length)];
    events.push({ minute: randomMinute(usedMinutes, 5, 88), cls: "", text: "Chance! " + userChance() });
    events.push({ minute: randomMinute(usedMinutes, 5, 88), cls: "", text: "Chance! " + aiChance() });
    if (Math.random() < 0.6) {
      const extra = userChanceTemplates[(userChanceTemplates.indexOf(userChance) + 1) % userChanceTemplates.length];
      events.push({ minute: randomMinute(usedMinutes, 5, 88), cls: "", text: "Close! " + extra() });
    }
    if (Math.random() < 0.6) {
      const extra = aiChanceTemplates[(aiChanceTemplates.indexOf(aiChance) + 1) % aiChanceTemplates.length];
      events.push({ minute: randomMinute(usedMinutes, 5, 88), cls: "", text: "Close! " + extra() });
    }

    events.push({ minute: 0, cls: "", text: "We are under way at the neutral ground: " + TEAM_NAME + " vs " + rivalTeam.name + "." });

    /* Half-time and full-time scorelines. */
    function scoreUpTo(limit) {
      let home = 0;
      let away = 0;
      events.forEach(function (event) {
        if (event.minute > limit || !event.cls) return;
        if (event.cls.indexOf("is-user-goal") !== -1) home += 1;
        if (event.cls.indexOf("is-ai-goal") !== -1) away += 1;
      });
      return TEAM_NAME + " " + home + "–" + away + " " + rivalTeam.name;
    }

    events.push({ minute: 45, cls: "", text: "Half-time: " + scoreUpTo(45) + "." });
    events.push({ minute: 90, cls: "", text: "Full-time: " + scoreUpTo(90) + "." });

    return events;
  }

  function penaltiesEvents(result, rivalTeam) {
    const events = [];
    const lines = [];
    if (result.penalties) {
      lines.push({
        minute: "PENS",
        cls: "is-goal",
        text: "Level after 90 minutes. Penalty shoot-out: " + TEAM_NAME + " " + result.penalties.home + "–" + result.penalties.away + " " + rivalTeam.name + "."
      });
    }
    return events.concat(lines);
  }

  function kickOff() {
    if (state.phase !== "match") return;
    const focalSlot = state.tactics.focal;
    if (focalSlot !== "ST" && focalSlot !== "LW") {
      showToast("Pick a focal forward first.");
      return;
    }

    clearArmed();
    const rival = rivalTemplate();
    const userStyle = state.tactics.style;
    const aiFocal = aiFocalSlot(state.aiRoster);
    const gap = ratingGap(state.aiRoster, state.userRoster);
    const aiStyle = chooseAiStyle(gap);

    const userTeam = buildUserTeam();
    const rivalTeam = buildRivalTeam(aiFocal, aiStyle);
    const result = E.simulateMatch(userTeam, rivalTeam, { neutral: true, knockout: true });

    const userWon = result.penalties
      ? result.penalties.home > result.penalties.away
      : result.homeGoals > result.awayGoals;

    const events = buildEvents(userTeam, rivalTeam, result, focalSlot, aiFocal)
      .concat(penaltiesEvents(result, rivalTeam))
      .sort(function (a, b) {
        const am = typeof a.minute === "number" ? a.minute : 100;
        const bm = typeof b.minute === "number" ? b.minute : 100;
        return am - bm;
      });

    state.result = {
      userGoals: result.homeGoals,
      aiGoals: result.awayGoals,
      penalties: result.penalties,
      outcome: userWon ? "win" : "loss",
      userStyle: userStyle,
      aiStyle: aiStyle,
      aiGap: gap,
      focal: focalSlot,
      aiFocal: aiFocal,
      userTeam: { overall: userTeam.overall, attack: userTeam.attack, defence: userTeam.defence },
      aiTeam: { overall: rivalTeam.overall, attack: rivalTeam.attack, defence: rivalTeam.defence },
      rivalName: rival.name,
      rivalShort: rival.short,
      rivalColor: rival.color,
      events: events
    };
    state.phase = "result";
    saveState();
    render();
    scrollTop();
  }

  /* ---------------------------------------------------------------
     Result view
  --------------------------------------------------------------- */
  function scoreText(result) {
    let text = result.userGoals + "–" + result.aiGoals;
    if (result.penalties) {
      text += " (" + result.penalties.home + "–" + result.penalties.away + " on penalties)";
    }
    return text;
  }

  function verdictLine(result) {
    const won = result.outcome === "win";
    const score = scoreText(result);
    return won
      ? "Your five beat " + result.rivalName + " " + score + "."
      : "Your five lost " + score + " to " + result.rivalName + ".";
  }

  function resultHeadline(result) {
    return result.outcome === "win" ? "Duel <span>won.</span>" : "Duel <span>lost.</span>";
  }

  function rivalStyleReason(result) {
    const gap = typeof result.aiGap === "number" ? result.aiGap : 0;
    if (gap <= -2) return "The rival was the underdog on rating, so they went all-out attack and gambled on an open game.";
    if (gap >= 2) return "The rival was the favourite on rating, so they sat in and played on the counter.";
    return "The rival rated the fives as evenly matched and kept it balanced.";
  }

  function validResult(result) {
    return !!(
      result &&
      typeof result === "object" &&
      typeof result.userGoals === "number" &&
      typeof result.aiGoals === "number" &&
      result.userTeam && typeof result.userTeam === "object" &&
      result.aiTeam && typeof result.aiTeam === "object" &&
      Array.isArray(result.events)
    );
  }

  function renderResult() {
    const result = state.result;
    if (!validResult(result)) {
      state.phase = state.userRoster.length === ROUNDS ? "match" : "draft";
      state.result = null;
      saveState();
      render();
      return;
    }

    const rivalTemplateRef = { short: result.rivalShort, color: result.rivalColor, name: result.rivalName };
    const won = result.outcome === "win";
    const userBySlot = rosterBySlot(state.userRoster);
    const aiBySlot = rosterBySlot(state.aiRoster);
    const userFocalKey = userBySlot[result.focal] ? result.focal : "ST";
    const aiFocalKey = aiBySlot[result.aiFocal] ? result.aiFocal : aiFocalSlot(state.aiRoster);
    const isArmed = armed.action === "new-draft";

    const scoreLine =
      '<div class="duel-scoreline">' +
        '<div class="team-side is-user">' +
          crestHtml({ short: "YOU", color: "#d8ff4f" }) +
          '<span class="team-name-big">' + escapeHtml(TEAM_NAME) + "</span>" +
          '<span class="team-rating">OVR ' + result.userTeam.overall + " · ATK " + result.userTeam.attack + " · DEF " + result.userTeam.defence + "</span>" +
        "</div>" +
        '<div class="duel-score">' +
          result.userGoals + "<span>–</span>" + result.aiGoals +
          "<small>" + (result.penalties
            ? result.penalties.home + "–" + result.penalties.away + " on penalties"
            : (won ? TEAM_NAME + " win" : result.rivalName + " win")) + "</small>" +
        "</div>" +
        '<div class="team-side away">' +
          crestHtml(rivalTemplateRef) +
          '<span class="team-name-big">' + escapeHtml(result.rivalName) + "</span>" +
          '<span class="team-rating">OVR ' + result.aiTeam.overall + " · ATK " + result.aiTeam.attack + " · DEF " + result.aiTeam.defence + "</span>" +
        "</div>" +
      "</div>";

    const log =
      '<ol class="duel-event-log">' +
        result.events.map(function (event) {
          return '<li class="' + event.cls + '"><b>' + escapeHtml(event.minute) + "'</b><span>" + escapeHtml(event.text) + "</span></li>";
        }).join("") +
      "</ol>";

    const verdict =
      verdictLine(result) + " " +
      "Your tactics: " + styleLabel(result.userStyle) + ", built around " + userBySlot[userFocalKey].name + ". " +
      "The rival's tactics: " + styleLabel(result.aiStyle) + ". " + rivalStyleReason(result);

    resultContent.innerHTML =
      '<div class="summary-hero ' + (won ? "is-win" : "is-loss") + '">' +
        '<span class="round-chip">Draft Duel · ' + (result.penalties ? "Penalties" : "Full time") + "</span>" +
        "<h1>" + resultHeadline(result) + "</h1>" +
        "<p>" + escapeHtml(verdict) + "</p>" +
        '<div class="summary-actions">' +
          '<button class="btn btn-lime" type="button" data-action="rematch">Rematch with these fives</button>' +
          '<button class="btn btn-light-outline" type="button" data-action="new-draft">' + (isArmed ? "Confirm new draft" : "Start a new draft") + "</button>" +
          '<a class="btn btn-light-outline" href="index.html">Back to hub</a>' +
        "</div>" +
      "</div>" +
      '<div class="duel-match-card">' +
        '<div class="matchday-top">' +
          '<span class="round-chip">' + (result.penalties ? "Shoot-out" : "Match report") + "</span>" +
          "<span>Duel · Neutral ground</span>" +
        "</div>" +
        scoreLine +
        log +
      "</div>" +
      '<div class="summary-grid">' +
        '<div class="panel">' +
          '<div class="panel-head"><h2>Your five</h2><span>' + E.formatMoney(totalPrice(state.userRoster)) + " spent</span></div>" +
          '<div class="panel-body">' +
            squadSummaryHtml(result.userTeam, E.formatMoney(totalPrice(state.userRoster))) +
            squadListHtml(state.userRoster, userFocalKey) +
            '<p class="board-hint" style="margin-top: 12px;">★ Your focal forward. Style: <strong>' + styleLabel(result.userStyle) + "</strong>.</p>" +
          "</div>" +
        "</div>" +
        '<div class="panel">' +
          '<div class="panel-head"><h3>' + escapeHtml(result.rivalName) + "</h3><span>" + E.formatMoney(totalPrice(state.aiRoster)) + " spent</span></div>" +
          '<div class="panel-body">' +
            squadSummaryHtml(result.aiTeam, E.formatMoney(totalPrice(state.aiRoster))) +
            squadListHtml(state.aiRoster, aiFocalKey) +
            '<p class="board-hint" style="margin-top: 12px;">★ Rival\'s focal forward. Style: <strong>' + styleLabel(result.aiStyle) + "</strong>.</p>" +
          "</div>" +
        "</div>" +
      "</div>";
  }

  function rematch() {
    if (state.phase !== "result") return;
    clearArmed();
    state.phase = "match";
    state.result = null;
    saveState();
    render();
    scrollTop();
    showToast("Same fives, fresh 90 minutes. Change your tactics or kick off again.");
  }

  /* ---------------------------------------------------------------
     Views and events
  --------------------------------------------------------------- */
  function render() {
    draftView.classList.toggle("is-active", state.phase === "draft");
    matchView.classList.toggle("is-active", state.phase === "match");
    resultView.classList.toggle("is-active", state.phase === "result");

    if (state.phase === "draft") renderDraft();
    else if (state.phase === "match") renderMatch();
    else renderResult();
  }

  main.addEventListener("click", function (event) {
    const target = event.target.closest("[data-action]");
    if (!target || target.disabled) return;
    const action = target.dataset.action;

    if (action === "pick") {
      pickPlayer(target.dataset.slot, target.dataset.name);
    } else if (action === "locked") {
      showToast("Your pick is locked in once the rival has answered. Use Undo round to change your last pick.");
    } else if (action === "undo-round") {
      undoRound();
    } else if (action === "new-draft") {
      if (armed.action === "new-draft") {
        startNewDraft("New draft, new rival. You pick first.");
      } else {
        armAction("new-draft", "Tap the confirm button again to clear both fives and start a new draft.");
        render();
      }
    } else if (action === "focal") {
      if (state.phase !== "match") return;
      state.tactics.focal = target.dataset.slot;
      saveState();
      renderMatch();
    } else if (action === "style") {
      if (state.phase !== "match") return;
      state.tactics.style = target.dataset.style;
      saveState();
      renderMatch();
    } else if (action === "kickoff") {
      kickOff();
    } else if (action === "rematch") {
      rematch();
    }
  });

  /* ---------------------------------------------------------------
     Start
  --------------------------------------------------------------- */
  state = loadState();
  saveState();
  render();
})();
