(function () {
  "use strict";

  const storage = window.FantasyEngine;

  const cup = storage.load("cup.v1", null);
  if (cup && cup.roster) {
    const saveBadge = document.getElementById("cupSave");
    const idleBadge = document.getElementById("cupIdle");
    let label = "Cup Run in progress";

    if (cup.view === "cup" && cup.tournament) {
      if (cup.tournament.stage === "done") {
        label = "Cup Run finished";
      } else {
        label = "Cup Run in progress";
      }
    } else if (cup.view === "summary") {
      label = "Cup Run finished";
    } else if (cup.roster.length >= 11) {
      label = "Squad full — ready for the cup";
    } else {
      label = cup.roster.length + "/11 drafted";
    }

    saveBadge.textContent = label;
    saveBadge.hidden = false;
    idleBadge.hidden = true;
  }

  const duel = storage.load("duel.v1", null);
  if (duel && duel.userRoster) {
    const saveBadge = document.getElementById("duelSave");
    const idleBadge = document.getElementById("duelIdle");
    let label = "Duel in progress · " + duel.userRoster.length + "/5 picked";
    if (duel.phase === "match") label = "Duel ready for kick-off";
    if (duel.phase === "result") label = "Last duel finished";

    saveBadge.textContent = label;
    saveBadge.hidden = false;
    idleBadge.hidden = true;
  }
})();
