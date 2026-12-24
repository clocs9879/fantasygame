/* Shared logic for Cup Run and Draft Duel. Exports window.FantasyEngine. */
(function () {
  "use strict";

  const STORAGE_PREFIX = "fantasy1v1.";

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function formatMoney(value) {
    return "$" + Number(value).toLocaleString("en-US") + "M";
  }

  function shuffle(items) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const temp = copy[i];
      copy[i] = copy[j];
      copy[j] = temp;
    }
    return copy;
  }

  /* ---------- Storage ---------- */
  function load(key, fallback) {
    try {
      const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  function save(key, value) {
    try {
      window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(value));
      return true;
    } catch (error) {
      return false;
    }
  }

  function remove(key) {
    try {
      window.localStorage.removeItem(STORAGE_PREFIX + key);
    } catch (error) {
      /* Storage is optional. */
    }
  }

  /* ---------- Draft maths ---------- */
  /*
    Cheapest possible way to fill the slots that have no player yet.
    futureSteals = how many of the very cheapest options at each remaining
    position might be taken by someone else before this manager picks there,
    so those options are skipped when working out the reserve.
  */
  function minCompletionCost(roster, slots, pool, extraUsedNames, futureSteals) {
    const used = new Set((roster || []).map(function (player) { return player.name; }));
    if (extraUsedNames) {
      extraUsedNames.forEach(function (name) { used.add(name); });
    }
    const steals = Math.max(0, futureSteals || 0);

    const remainingSlots = slots.filter(function (slot) {
      return !(roster || []).some(function (player) { return player.slot === slot.id; });
    });

    let total = 0;
    for (const slot of remainingSlots) {
      const options = (pool[slot.position] || [])
        .filter(function (player) { return !used.has(player.name); })
        .sort(function (a, b) { return a.price - b.price; });

      if (options.length <= steals) return Infinity;
      total += options[steals].price;
      used.add(options[steals].name);
    }
    return total;
  }

  function getDraftOptions(slot, roster, slots, pool, budget, usedNames, futureSteals) {
    const used = new Set(usedNames || []);
    roster.forEach(function (player) { used.add(player.name); });

    return (pool[slot.position] || [])
      .filter(function (player) { return !used.has(player.name); })
      .map(function (player) {
        const budgetLeft = budget - player.price;
        const testRoster = roster.concat([{
          slot: slot.id,
          position: slot.position,
          name: player.name,
          rating: player.rating,
          price: player.price
        }]);

        let reason = "";
        let canPick = true;
        if (budgetLeft < 0) {
          reason = "Over budget";
          canPick = false;
        } else if (minCompletionCost(testRoster, slots, pool, used, futureSteals) > budgetLeft) {
          reason = "Breaks the budget";
          canPick = false;
        }

        return {
          name: player.name,
          rating: player.rating,
          price: player.price,
          canPick: canPick,
          reason: reason
        };
      })
      .sort(function (a, b) {
        if (a.canPick !== b.canPick) return a.canPick ? -1 : 1;
        return b.rating - a.rating || a.price - b.price;
      });
  }

  /*
    The AI picks after the user in the same round, but after that the user gets
    first go at every future position. So the AI plans with one "steal" per
    remaining position: it never relies on a future player being the cheapest
    one left. If even that is too tight it relaxes the plan step by step rather
    than ever returning nothing.
  */
  function aiPickForSlot(slot, roster, slots, pool, budget, usedNames) {
    const plans = [1, 0];
    let valid = [];

    for (const steals of plans) {
      valid = getDraftOptions(slot, roster, slots, pool, budget, usedNames, steals)
        .filter(function (option) { return option.canPick; });
      if (valid.length) break;
    }

    if (valid.length === 0) {
      /* Last resort: any player left for this position that fits the budget. */
      const used = new Set(usedNames || []);
      roster.forEach(function (player) { used.add(player.name); });
      valid = (pool[slot.position] || [])
        .filter(function (player) { return !used.has(player.name) && player.price <= budget; })
        .sort(function (a, b) { return a.price - b.price; })
        .slice(0, 1);
    }

    if (valid.length === 0) return null;

    const topChoices = valid.slice(0, Math.min(2, valid.length));
    if (topChoices.length === 1 || Math.random() < 0.65) return topChoices[0];
    return topChoices[topChoices.length - 1];
  }

  /* ---------- Squad ratings ---------- */
  function average(list) {
    if (!list.length) return 0;
    return list.reduce(function (sum, item) { return sum + item.rating; }, 0) / list.length;
  }

  function scorerWeight(position) {
    switch (position) {
      case "ST": return 5.4;
      case "LW":
      case "RW": return 3.6;
      case "CM": return 1.8;
      case "LB":
      case "RB": return 0.55;
      case "CB": return 0.45;
      case "GK": return 0.04;
      default: return 1;
    }
  }

  function createUserTeam(roster, name, mode) {
    const bySlot = {};
    roster.forEach(function (player) { bySlot[player.slot] = player; });

    const scorers = roster.map(function (player) {
      return { name: player.name, weight: scorerWeight(player.position) };
    });

    if (mode === "duel") {
      const overall = Math.round(average(roster));
      const attack = average([bySlot.ST, bySlot.LW]) * 0.78 + bySlot.CM.rating * 0.22;
      const defence = bySlot.CB.rating * 0.7 + bySlot.GK.rating * 0.3;
      return {
        id: "YOU",
        name: name || "Your Five",
        short: "YOU",
        color: "#d8ff4f",
        isUser: true,
        overall: overall,
        attack: Math.round(attack * 10) / 10,
        defence: Math.round(defence * 10) / 10,
        scorers: scorers
      };
    }

    const overall = Math.round(average(roster));
    const attack = average([bySlot.LW, bySlot.ST, bySlot.RW]) * 0.8 + average([bySlot.CM1, bySlot.CM2, bySlot.CM3]) * 0.2;
    const defence = average([bySlot.LB, bySlot.CB1, bySlot.CB2, bySlot.RB]) * 0.65 + bySlot.GK.rating * 0.35;

    return {
      id: "YOU",
      name: name || "Your XI",
      short: "YOU",
      color: "#d8ff4f",
      isUser: true,
      overall: overall,
      attack: Math.round(attack * 10) / 10,
      defence: Math.round(defence * 10) / 10,
      scorers: scorers
    };
  }

  function createAiTeam(template) {
    return {
      id: template.id,
      name: template.name,
      short: template.short,
      color: template.color,
      isUser: false,
      overall: template.overall,
      attack: template.overall + 1.5,
      defence: template.overall - 1,
      scorers: template.stars.map(function (star) { return { name: star, weight: 1 }; })
    };
  }

  function createAiSquadTeam(roster, template) {
    const team = createUserTeam(roster, template.name, "duel");
    team.id = template.id;
    team.short = template.short;
    team.color = template.color;
    team.isUser = false;
    return team;
  }

  /* ---------- Match simulation ---------- */
  function poisson(lambda) {
    const limit = Math.exp(-lambda);
    let goals = 0;
    let product = 1;
    do {
      goals += 1;
      product *= Math.random();
    } while (product > limit);
    return goals - 1;
  }

  function pickScorer(team) {
    if (!team.scorers || team.scorers.length === 0) return team.name;
    const total = team.scorers.reduce(function (sum, scorer) { return sum + scorer.weight; }, 0);
    let roll = Math.random() * total;
    for (const scorer of team.scorers) {
      roll -= scorer.weight;
      if (roll <= 0) return scorer.name;
    }
    return team.scorers[team.scorers.length - 1].name;
  }

  function shootout(homeTeam, awayTeam) {
    const homeChance = clamp(0.74 + (homeTeam.overall - awayTeam.overall) * 0.006, 0.6, 0.88);
    const awayChance = clamp(0.74 + (awayTeam.overall - homeTeam.overall) * 0.006, 0.6, 0.88);
    let homeScore = 0;
    let awayScore = 0;

    for (let kick = 0; kick < 5; kick += 1) {
      if (Math.random() < homeChance) homeScore += 1;
      if (Math.random() < awayChance) awayScore += 1;
    }

    let guard = 0;
    while (homeScore === awayScore && guard < 20) {
      if (Math.random() < homeChance) homeScore += 1;
      if (Math.random() < awayChance) awayScore += 1;
      guard += 1;
    }
    if (homeScore === awayScore) homeScore += 1;

    return { home: homeScore, away: awayScore };
  }

  function simulateMatch(homeTeam, awayTeam, options) {
    const opts = options || {};
    const homeBoost = opts.neutral ? 0 : 0.12;
    const homeExpected = clamp(1.28 + (homeTeam.attack - awayTeam.defence) / 13 + homeBoost, 0.25, 3.4);
    const awayExpected = clamp(1.2 + (awayTeam.attack - homeTeam.defence) / 13, 0.25, 3.4);

    const homeGoals = Math.min(6, poisson(homeExpected));
    const awayGoals = Math.min(6, poisson(awayExpected));

    const homeScorers = [];
    const awayScorers = [];
    for (let i = 0; i < homeGoals; i += 1) homeScorers.push(pickScorer(homeTeam));
    for (let i = 0; i < awayGoals; i += 1) awayScorers.push(pickScorer(awayTeam));

    let penalties = null;
    if (opts.knockout && homeGoals === awayGoals) {
      penalties = shootout(homeTeam, awayTeam);
    }

    return {
      homeGoals: homeGoals,
      awayGoals: awayGoals,
      homeScorers: homeScorers,
      awayScorers: awayScorers,
      penalties: penalties
    };
  }

  /* ---------- Cup fixtures and tables ---------- */
  function buildGroupFixtures(groups) {
    const fixtures = [];
    Object.keys(groups).forEach(function (groupKey) {
      const ids = groups[groupKey];
      const script = [
        [[ids[0], ids[3]], [ids[1], ids[2]]],
        [[ids[0], ids[2]], [ids[3], ids[1]]],
        [[ids[0], ids[1]], [ids[2], ids[3]]]
      ];

      script.forEach(function (roundPairs, roundIndex) {
        roundPairs.forEach(function (pair, matchIndex) {
          fixtures.push({
            id: "g" + groupKey + "r" + roundIndex + "m" + matchIndex,
            stage: "group",
            group: groupKey,
            round: roundIndex,
            home: pair[0],
            away: pair[1],
            played: false,
            homeGoals: 0,
            awayGoals: 0,
            penalties: null,
            homeScorers: [],
            awayScorers: []
          });
        });
      });
    });
    return fixtures;
  }

  function createCupTournament(teams, groups) {
    return {
      stage: "groups",
      round: 0,
      groups: groups,
      teams: teams,
      fixtures: buildGroupFixtures(groups),
      champion: null,
      userFinish: null,
      topScorers: {}
    };
  }

  function teamById(tournament, id) {
    return tournament.teams.find(function (team) { return team.id === id; });
  }

  function computeStandings(tournament, groupKey) {
    const ids = tournament.groups[groupKey];
    const rows = {};
    ids.forEach(function (id) {
      rows[id] = { id: id, played: 0, won: 0, drawn: 0, lost: 0, gf: 0, ga: 0, gd: 0, points: 0 };
    });

    tournament.fixtures
      .filter(function (match) { return match.stage === "group" && match.group === groupKey && match.played; })
      .forEach(function (match) {
        const home = rows[match.home];
        const away = rows[match.away];
        if (!home || !away) return;
        home.played += 1;
        away.played += 1;
        home.gf += match.homeGoals;
        home.ga += match.awayGoals;
        away.gf += match.awayGoals;
        away.ga += match.homeGoals;
        if (match.homeGoals > match.awayGoals) {
          home.won += 1;
          home.points += 3;
          away.lost += 1;
        } else if (match.homeGoals < match.awayGoals) {
          away.won += 1;
          away.points += 3;
          home.lost += 1;
        } else {
          home.drawn += 1;
          away.drawn += 1;
          home.points += 1;
          away.points += 1;
        }
      });

    Object.keys(rows).forEach(function (id) {
      rows[id].gd = rows[id].gf - rows[id].ga;
    });

    return Object.keys(rows)
      .map(function (id) { return rows[id]; })
      .sort(function (a, b) {
        return b.points - a.points || b.gd - a.gd || b.gf - a.gf || a.id.localeCompare(b.id);
      });
  }

  function recordScorers(topScorers, team, scorerNames) {
    scorerNames.forEach(function (name) {
      if (!topScorers[name]) {
        topScorers[name] = { name: name, team: team.short, goals: 0 };
      }
      topScorers[name].goals += 1;
    });
  }

  function simulateFixture(tournament, fixture, options) {
    const opts = options || {};
    const homeTeam = teamById(tournament, fixture.home);
    const awayTeam = teamById(tournament, fixture.away);
    const result = simulateMatch(homeTeam, awayTeam, { knockout: opts.knockout });
    fixture.played = true;
    fixture.homeGoals = result.homeGoals;
    fixture.awayGoals = result.awayGoals;
    fixture.penalties = result.penalties;
    fixture.homeScorers = result.homeScorers;
    fixture.awayScorers = result.awayScorers;

    if (tournament.topScorers) {
      recordScorers(tournament.topScorers, homeTeam, result.homeScorers);
      recordScorers(tournament.topScorers, awayTeam, result.awayScorers);
    }
    return result;
  }

  function winnerOf(fixture) {
    if (!fixture.played) return null;
    if (fixture.homeGoals > fixture.awayGoals) return fixture.home;
    if (fixture.awayGoals > fixture.homeGoals) return fixture.away;
    if (fixture.penalties) {
      return fixture.penalties.home > fixture.penalties.away ? fixture.home : fixture.away;
    }
    return null;
  }

  function loserOf(fixture) {
    const winner = winnerOf(fixture);
    if (!winner) return null;
    return winner === fixture.home ? fixture.away : fixture.home;
  }

  function roundFixtures(tournament, stage, round) {
    return tournament.fixtures.filter(function (match) {
      return match.stage === stage && match.round === round;
    });
  }

  function userFixtureForRound(tournament, stage, round) {
    return roundFixtures(tournament, stage, round).find(function (match) {
      return match.home === "YOU" || match.away === "YOU";
    }) || null;
  }

  /* Plays the current round. Returns { finished: boolean, userOut: boolean }. */
  function playNextRound(tournament) {
    if (tournament.stage === "done") return { finished: true, userOut: false };

    if (tournament.stage === "groups") {
      const round = tournament.round;
      roundFixtures(tournament, "group", round).forEach(function (fixture) {
        if (!fixture.played) simulateFixture(tournament, fixture, {});
      });

      if (round < 2) {
        tournament.round = round + 1;
        return { finished: false, userOut: false, stageDone: "group round" };
      }

      /* Group stage over: seed the semi-finals. */
      const tableA = computeStandings(tournament, "A");
      const tableB = computeStandings(tournament, "B");
      tournament.finalStandings = { A: tableA, B: tableB };

      const userQualified = tableA.slice(0, 2).some(function (row) { return row.id === "YOU"; });
      if (!userQualified) {
        tournament.userFinish = "Group stage";
      }

      const semiFixtures = [
        { id: "sf1", stage: "sf", round: 0, home: tableA[0].id, away: tableB[1].id, played: false, homeGoals: 0, awayGoals: 0, penalties: null, homeScorers: [], awayScorers: [] },
        { id: "sf2", stage: "sf", round: 0, home: tableB[0].id, away: tableA[1].id, played: false, homeGoals: 0, awayGoals: 0, penalties: null, homeScorers: [], awayScorers: [] }
      ];
      tournament.fixtures = tournament.fixtures.concat(semiFixtures);
      tournament.stage = "knockout";
      tournament.round = 0;

      if (!userQualified) {
        simulateRemainingKnockout(tournament);
        return { finished: true, userOut: true, stageDone: "group stage" };
      }
      return { finished: false, userOut: false, stageDone: "group stage" };
    }

    if (tournament.stage === "knockout" && tournament.round === 0) {
      roundFixtures(tournament, "sf", 0).forEach(function (fixture) {
        if (!fixture.played) simulateFixture(tournament, fixture, { knockout: true });
      });

      const semis = roundFixtures(tournament, "sf", 0);
      const userSemi = semis.find(function (match) { return match.home === "YOU" || match.away === "YOU"; });
      const userWonSemi = userSemi && winnerOf(userSemi) === "YOU";

      const finalFixture = {
        id: "final",
        stage: "final",
        round: 1,
        home: winnerOf(semis[0]),
        away: winnerOf(semis[1]),
        played: false,
        homeGoals: 0,
        awayGoals: 0,
        penalties: null,
        homeScorers: [],
        awayScorers: []
      };
      tournament.fixtures.push(finalFixture);

      if (!userWonSemi) {
        if (userSemi) tournament.userFinish = "Semi-final";
        simulateRemainingKnockout(tournament);
        return { finished: true, userOut: true, stageDone: "semi-finals" };
      }

      tournament.round = 1;
      return { finished: false, userOut: false, stageDone: "semi-finals" };
    }

    /* Final */
    const finalFixture = tournament.fixtures.find(function (match) { return match.stage === "final"; });
    if (finalFixture && !finalFixture.played) {
      simulateFixture(tournament, finalFixture, { knockout: true });
    }
    finishKnockout(tournament);
    return { finished: true, userOut: false, stageDone: "final" };
  }

  function simulateRemainingKnockout(tournament) {
    /* Semis may already be played. Play them if not, then the final. */
    roundFixtures(tournament, "sf", 0).forEach(function (fixture) {
      if (!fixture.played) simulateFixture(tournament, fixture, { knockout: true });
    });

    let finalFixture = tournament.fixtures.find(function (match) { return match.stage === "final"; });
    if (!finalFixture) {
      const semis = roundFixtures(tournament, "sf", 0);
      if (semis.length === 2) {
        finalFixture = {
          id: "final",
          stage: "final",
          round: 1,
          home: winnerOf(semis[0]),
          away: winnerOf(semis[1]),
          played: false,
          homeGoals: 0,
          awayGoals: 0,
          penalties: null,
          homeScorers: [],
          awayScorers: []
        };
        tournament.fixtures.push(finalFixture);
      }
    }
    if (finalFixture && !finalFixture.played) {
      simulateFixture(tournament, finalFixture, { knockout: true });
    }
    finishKnockout(tournament);
  }

  function finishKnockout(tournament) {
    const finalFixture = tournament.fixtures.find(function (match) { return match.stage === "final"; });
    if (!finalFixture) return;
    tournament.champion = winnerOf(finalFixture);
    tournament.stage = "done";

    if (!tournament.userFinish) {
      if (tournament.champion === "YOU") {
        tournament.userFinish = "Champion";
      } else if (finalFixture.home === "YOU" || finalFixture.away === "YOU") {
        tournament.userFinish = "Runner-up";
      } else {
        tournament.userFinish = "Knockout stage";
      }
    }
  }

  window.FantasyEngine = {
    clamp: clamp,
    formatMoney: formatMoney,
    shuffle: shuffle,
    load: load,
    save: save,
    remove: remove,
    minCompletionCost: minCompletionCost,
    getDraftOptions: getDraftOptions,
    aiPickForSlot: aiPickForSlot,
    createUserTeam: createUserTeam,
    createAiTeam: createAiTeam,
    createAiSquadTeam: createAiSquadTeam,
    simulateMatch: simulateMatch,
    shootout: shootout,
    createCupTournament: createCupTournament,
    teamById: teamById,
    computeStandings: computeStandings,
    roundFixtures: roundFixtures,
    userFixtureForRound: userFixtureForRound,
    simulateFixture: simulateFixture,
    winnerOf: winnerOf,
    loserOf: loserOf,
    playNextRound: playNextRound
  };
})();
