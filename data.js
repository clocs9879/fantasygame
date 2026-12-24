/* Shared player pool and teams for both Fantasy 1v1 games. */
(function () {
  "use strict";

  const PLAYERS = {
    GK: [
      { name: "Yashin", rating: 94, price: 48 },
      { name: "Buffon", rating: 93, price: 46 },
      { name: "Courtois", rating: 90, price: 38 },
      { name: "Alisson", rating: 89, price: 37 },
      { name: "Donnarumma", rating: 89, price: 32 },
      { name: "Neuer", rating: 88, price: 28 },
      { name: "Ter Stegen", rating: 88, price: 26 },
      { name: "Maignan", rating: 87, price: 24 },
      { name: "Raya", rating: 84, price: 16 }
    ],
    CB: [
      { name: "Puyol", rating: 94, price: 44 },
      { name: "Nesta", rating: 93, price: 52 },
      { name: "Cannavaro", rating: 92, price: 50 },
      { name: "Van Dijk", rating: 90, price: 48 },
      { name: "Kompany", rating: 89, price: 34 },
      { name: "Dias", rating: 88, price: 42 },
      { name: "Rudiger", rating: 88, price: 40 },
      { name: "Saliba", rating: 87, price: 38 },
      { name: "Koulibaly", rating: 85, price: 22 },
      { name: "Akanji", rating: 84, price: 18 }
    ],
    LB: [
      { name: "Roberto Carlos", rating: 96, price: 62 },
      { name: "Maldini", rating: 95, price: 64 },
      { name: "Davies", rating: 88, price: 38 },
      { name: "Theo", rating: 87, price: 30 },
      { name: "Lizarazu", rating: 87, price: 18 },
      { name: "Jordi Alba", rating: 86, price: 20 },
      { name: "Robertson", rating: 85, price: 22 },
      { name: "Cucurella", rating: 83, price: 14 }
    ],
    RB: [
      { name: "Cafu", rating: 95, price: 56 },
      { name: "Dani Alves", rating: 93, price: 46 },
      { name: "Hakimi", rating: 88, price: 30 },
      { name: "Trent", rating: 87, price: 28 },
      { name: "Carvajal", rating: 85, price: 22 },
      { name: "Walker", rating: 84, price: 20 },
      { name: "Dumfries", rating: 84, price: 16 },
      { name: "Wan-Bissaka", rating: 82, price: 12 }
    ],
    CM: [
      { name: "Zidane", rating: 97, price: 85 },
      { name: "Xavi", rating: 94, price: 62 },
      { name: "Iniesta", rating: 94, price: 60 },
      { name: "Pirlo", rating: 94, price: 58 },
      { name: "Modric", rating: 92, price: 50 },
      { name: "De Bruyne", rating: 92, price: 56 },
      { name: "Vieira", rating: 91, price: 42 },
      { name: "Bellingham", rating: 90, price: 46 },
      { name: "Rodri", rating: 90, price: 44 },
      { name: "Wirtz", rating: 90, price: 48 },
      { name: "Pedri", rating: 89, price: 38 },
      { name: "Valverde", rating: 88, price: 32 },
      { name: "Gavi", rating: 85, price: 20 }
    ],
    LW: [
      { name: "Ronaldinho", rating: 96, price: 70 },
      { name: "Vini Jr", rating: 91, price: 34 },
      { name: "Hazard", rating: 90, price: 28 },
      { name: "Neymar", rating: 90, price: 32 },
      { name: "Ribery", rating: 89, price: 26 },
      { name: "Ginola", rating: 89, price: 24 },
      { name: "Kvara", rating: 86, price: 18 }
    ],
    ST: [
      { name: "Ronaldo Nazario", rating: 97, price: 88 },
      { name: "Pele", rating: 97, price: 86 },
      { name: "Puskas", rating: 95, price: 56 },
      { name: "Van Basten", rating: 94, price: 58 },
      { name: "Haaland", rating: 92, price: 60 },
      { name: "Mbappe", rating: 92, price: 54 },
      { name: "Cristiano Ronaldo", rating: 92, price: 50 },
      { name: "Batistuta", rating: 91, price: 42 },
      { name: "Suarez", rating: 90, price: 40 },
      { name: "Kane", rating: 89, price: 36 }
    ],
    RW: [
      { name: "Messi", rating: 97, price: 90 },
      { name: "Garrincha", rating: 96, price: 62 },
      { name: "Best", rating: 93, price: 52 },
      { name: "Figo", rating: 93, price: 48 },
      { name: "Bale", rating: 91, price: 44 },
      { name: "Salah", rating: 91, price: 42 },
      { name: "Yamal", rating: 90, price: 40 },
      { name: "Saka", rating: 88, price: 32 }
    ]
  };

  const CUP_FORMATION = {
    name: "4-3-3",
    rows: [
      ["LW", "ST", "RW"],
      ["CM1", "CM2", "CM3"],
      ["LB", "CB1", "CB2", "RB"],
      ["GK"]
    ],
    slots: [
      { id: "LW", position: "LW", label: "LW", role: "Forward" },
      { id: "ST", position: "ST", label: "ST", role: "Forward" },
      { id: "RW", position: "RW", label: "RW", role: "Forward" },
      { id: "CM1", position: "CM", label: "CM", role: "Midfield" },
      { id: "CM2", position: "CM", label: "CM", role: "Midfield" },
      { id: "CM3", position: "CM", label: "CM", role: "Midfield" },
      { id: "LB", position: "LB", label: "LB", role: "Defence" },
      { id: "CB1", position: "CB", label: "CB", role: "Defence" },
      { id: "CB2", position: "CB", label: "CB", role: "Defence" },
      { id: "RB", position: "RB", label: "RB", role: "Defence" },
      { id: "GK", position: "GK", label: "GK", role: "Goalkeeper" }
    ]
  };

  const DUEL_FORMATION = {
    name: "1-1-2-1",
    rows: [["ST"], ["LW", "CM"], ["CB"], ["GK"]],
    slots: [
      { id: "ST", position: "ST", label: "ST", role: "Forward" },
      { id: "LW", position: "LW", label: "LW", role: "Forward" },
      { id: "CM", position: "CM", label: "CM", role: "Midfield" },
      { id: "CB", position: "CB", label: "CB", role: "Defence" },
      { id: "GK", position: "GK", label: "GK", role: "Goalkeeper" }
    ]
  };

  const AI_TEAMS = [
    {
      id: "t1",
      name: "Riverton Rovers",
      short: "RIV",
      overall: 83,
      color: "#3d7dff",
      stars: ["A. Vale", "M. Costa", "T. Rowe"]
    },
    {
      id: "t2",
      name: "Polaris SC",
      short: "POL",
      overall: 84,
      color: "#d8ff4f",
      stars: ["O. Lind", "H. Adeyemi", "P. Novak"]
    },
    {
      id: "t3",
      name: "Albion United",
      short: "ALB",
      overall: 85,
      color: "#ff6b4a",
      stars: ["N. Petrov", "E. Diallo", "C. Moore"]
    },
    {
      id: "t4",
      name: "Kingsbridge Athletic",
      short: "KBA",
      overall: 86,
      color: "#54d6c8",
      stars: ["L. Hart", "D. Okafor", "S. Ibarra"]
    },
    {
      id: "t5",
      name: "Harbour City",
      short: "HAR",
      overall: 87,
      color: "#ffd166",
      stars: ["J. Tanaka", "R. Silva", "K. Mensah"]
    },
    {
      id: "t6",
      name: "Redwood FC",
      short: "RED",
      overall: 88,
      color: "#f78fb3",
      stars: ["V. Moretti", "B. Achebe", "F. Lindqvist"]
    },
    {
      id: "t7",
      name: "Astoria 04",
      short: "AST",
      overall: 89,
      color: "#b69cff",
      stars: ["M. Duarte", "A. Kovac", "G. Rossi"]
    }
  ];

  window.FANTASY_DATA = {
    PLAYERS: PLAYERS,
    CUP_FORMATION: CUP_FORMATION,
    DUEL_FORMATION: DUEL_FORMATION,
    AI_TEAMS: AI_TEAMS,
    CUP_BUDGET: 450,
    CUP_TEAM_NAME: "Your XI",
    DUEL_BUDGET: 160,
    DUEL_ROUNDS: 5
  };
})();
