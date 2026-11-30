/*
 * Homepage figure: dots that rearrange themselves into nine small charts drawn
 * from seven pieces of the site owner's work, each from that work's own data.
 *
 *   1  PARTYPRESS working paper      press releases as text, coloured by topic
 *   2  APSR 2024 (elite cues)        searches for "liberate" by US state
 *   3  APSR 2024 (elite cues)        the article's estimates for mobility afterwards
 *   4  Comparative Political Studies each party's net support for climate policy
 *   5  APSR 2026 (NHS)               GP practices closing, year by year, on a map
 *   6  Perspectives on Politics 2024 what women and men name as the top issue
 *   7  PARTYPRESS working paper      what else energy releases talk about (Fig. 2b)
 *   8  Energy bills working paper    how energy-efficient homes were, on a map
 *   9  Political Communication 2024  each member's opposition to COVID policies
 *
 * The numbers live in _data/hero_figure.json, built by bin/build-hero-data.py and
 * inlined into the page by _layouts/home.liquid. Styles: _sass/_custom.scss
 * (.hero-figure). Colors: the --series-* CSS variables in _sass/_themes.scss.
 *
 * Behaviour: autoplays unless the visitor prefers reduced motion; pauses when
 * off-screen or in a background tab; a pager and a Pause button give control
 * (pausing also stops a figure mid-way); pointing at a value shows it where the
 * figure has one. Two figures move in a second step after the dots arrive (the GP
 * closures year by year, the COVID members from 2020 to 2022); a paused visitor,
 * or one who prefers reduced motion, sees where that step ends.
 */
(function () {
  "use strict";
  var root = document.querySelector("[data-hero-figure]");
  var dataEl = document.getElementById("hero-figure-data");
  if (!root || !dataEl) return;
  var canvas = root.querySelector("canvas");
  var captionEl = root.querySelector("[data-hero-caption]");
  var legendEl = root.querySelector("[data-hero-legend]");
  var sourceEl = root.querySelector("[data-hero-source]");
  var figcaptionEl = root.querySelector("figcaption");
  var pagerEl = root.querySelector("[data-hero-pager]");
  var pauseBtn = root.querySelector("[data-hero-pause]");
  var ctx = canvas.getContext("2d");
  if (!ctx) return;
  var DATA;
  try {
    DATA = JSON.parse(dataEl.textContent);
  } catch (err) {
    return;
  }
  var PRESS = DATA.press;
  var WEDGE = DATA.wedge;
  var ENERGY = DATA.energy;
  var CLOSURES = DATA.closures;
  var LIBERATE = DATA.liberate;
  var COVID = DATA.covid;
  var POP = DATA.pop;
  var EFFICIENCY = DATA.efficiency;
  if (!PRESS || !WEDGE || !ENERGY || !CLOSURES || !LIBERATE || !LIBERATE.mobility || !COVID || !POP || !EFFICIENCY) return;

  // Colour codes: an index into the five series colours, or one of these.
  var MUTED = -1; // pale grey: background marks
  var INK = -2; // text colour
  var DIM = -3; // secondary text colour: data marks that are not highlighted
  var RAMP = -10; // RAMP - k: step k (0-3) of the blue-to-orange scale of the energy map
  var BLUE = 0;
  var ORANGE = 1;
  var AQUA = 2;
  var YELLOW = 3;
  var MAGENTA = 4;
  var SERIES = ["blue", "orange", "aqua", "yellow", "magenta"];

  var MOVE = 1500; // ms each dot takes to travel
  var STAGGER = 500; // ms spread of start times
  var HOLD = 6500; // ms a finished figure stays put

  /* ---------- helpers ---------- */

  function mulberry32(seed) {
    return function () {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffledIndices(n, seed) {
    var rand = mulberry32(seed);
    var out = [];
    for (var i = 0; i < n; i++) out.push(i);
    for (var j = n - 1; j > 0; j--) {
      var k = Math.floor(rand() * (j + 1));
      var tmp = out[j];
      out[j] = out[k];
      out[k] = tmp;
    }
    return out;
  }
  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }
  function ease(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  function smooth(a, b, v) {
    var t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function parseColor(str) {
    var s = str.trim();
    if (s[0] === "#") {
      if (s.length === 4) s = "#" + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
      return [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
    }
    var m = s.match(/[\d.]+/g) || [0, 0, 0];
    return [+m[0], +m[1], +m[2]];
  }
  function mix(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function rgb(c, a) {
    return "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (a === undefined ? 1 : a) + ")";
  }
  function num(n) {
    return n.toLocaleString("en-GB");
  }
  function signed(v, digits) {
    var s = Math.abs(v).toFixed(digits || 0);
    return (v < 0 && +s !== 0 ? "−" : v > 0 && +s !== 0 ? "+" : "") + s;
  }
  function sum(list) {
    return list.reduce(function (a, b) {
      return a + b;
    }, 0);
  }

  /* ---------- how many dots, and what they stand for ---------- */

  var PRACTICES = CLOSURES.points; // [km east, km north, year closed]
  var STATES = LIBERATE.states; // [abbreviation, name, search interest]
  var SEARCHES = sum(
    STATES.map(function (s) {
      return s[2];
    })
  );
  var CELLS = EFFICIENCY.cells; // [column, row, mean rating, certificates]
  var MEMBERS = COVID.members; // [party, % opposing in period 1, in period 2, tweets, tweets]
  var ISSUES = POP.issues;
  var POP_DOTS = (POP.us.months.length + POP.uk.months.length) * ISSUES.length * 2;
  var TEXT_MARKS = 1000; // marks in the text figure

  // Enough dots for the largest figure; the others shrink their spares to nothing.
  var N = Math.max(TEXT_MARKS, PRACTICES.length, SEARCHES, CELLS.length, POP_DOTS, MEMBERS.length);

  // Each figure deals the dots out in its own shuffled order, so that a dot's next
  // job is unrelated to its last one and the transitions mix thoroughly.
  var order = {
    text: shuffledIndices(N, 42),
    liberate: shuffledIndices(N, 17),
    mobility: shuffledIndices(N, 23),
    wedge: shuffledIndices(N, 29),
    closures: shuffledIndices(N, 3),
    pop: shuffledIndices(N, 61),
    energy: shuffledIndices(N, 20261129),
    efficiency: shuffledIndices(N, 8),
    covid: shuffledIndices(N, 5),
  };
  var jitter = (function () {
    var rand = mulberry32(99);
    var out = [];
    for (var i = 0; i < N; i++) out.push(rand() * 2 - 1);
    return out;
  })();
  function jitter2(i) {
    return jitter[(i * 7 + 13) % N];
  }

  /* ---------- captions, legends, sources ---------- */

  var TOPIC_COLORS = [BLUE, ORANGE, YELLOW, MAGENTA];
  // Radical right first (as in the data), drawn in ink like the article's black line.
  var WEDGE_COLORS = [INK, BLUE, MAGENTA, AQUA, YELLOW, ORANGE];
  var TOP_TOPICS = PRESS.topics.slice(0, TOPIC_COLORS.length);
  var SENTENCES_PER_MARK = PRESS.sentences / TEXT_MARKS;
  var namedStates = STATES.filter(function (s) {
    return LIBERATE.named.indexOf(s[0]) >= 0;
  })
    .sort(function (a, b) {
      return b[2] - a[2];
    })
    .map(function (s) {
      return s[1];
    });
  function listing(items) {
    return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
  }
  var MOBILITY = LIBERATE.mobility;
  function peak(rows, sign) {
    return rows.reduce(function (best, r) {
      return sign * r[1] > sign * best[1] ? r : best;
    });
  }
  function longDate(iso) {
    return new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  }
  function monthYear(iso) {
    return new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  }
  var COVID_PERIODS = COVID.periods.map(function (p) {
    var from = new Date(p[0] + "T00:00:00Z").toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
    return from + "–" + monthYear(p[1]);
  });
  // Energy map classes: the quarters of the grid squares by average rating, so each
  // colour covers as many squares as the others and the regional pattern shows.
  var RATING_BREAKS = (function () {
    var v = CELLS.map(function (c) {
      return c[2];
    }).sort(function (a, b) {
      return a - b;
    });
    return [0.25, 0.5, 0.75].map(function (q) {
      return v[Math.floor(q * v.length)];
    });
  })();
  var QUARTERS_OF = ["the most efficient quarter", "the second quarter", "the third quarter", "the least efficient quarter"];
  function ratingClass(v) {
    var k = 0;
    while (k < RATING_BREAKS.length && v >= RATING_BREAKS[k]) k++;
    return k;
  }
  // PoP: issues ordered by how much more women than men name them, across both countries.
  var POP_ORDER = ISSUES.map(function (name, k) {
    return { k: k, gap: POP.us.means[k][0] - POP.us.means[k][1] + POP.uk.means[k][0] - POP.uk.means[k][1] };
  })
    .sort(function (a, b) {
      return b.gap - a.gap;
    })
    .map(function (o) {
      return o.k;
    });
  var POP_WOMEN = POP_ORDER.slice(0, 1).map(function (k) {
    return ISSUES[k].toLowerCase();
  });
  var POP_MEN = POP_ORDER.slice(-3)
    .reverse()
    .map(function (k) {
      return ISSUES[k] === "Economy" ? "the economy" : ISSUES[k].toLowerCase();
    });

  var FIGURES = [
    {
      caption:
        "PARTYPRESS codes " +
        num(PRESS.documents) +
        " press releases from " +
        PRESS.parties +
        " parties in " +
        PRESS.countries +
        " European democracies, sentence by sentence, into " +
        PRESS.topics.length +
        " policy topics. Each mark is about " +
        num(Math.round(SENTENCES_PER_MARK / 100) * 100) +
        " sentences.",
      legend: TOP_TOPICS.map(function (t, k) {
        return [TOPIC_COLORS[k], t.name + " " + Math.round(t.share) + "%"];
      }).concat([[MUTED, "Everything else"]]),
      source: PRESS.source,
      build: figText,
    },
    {
      caption:
        "On 17 April 2020 Donald Trump tweeted “LIBERATE” at " +
        listing(namedStates) +
        ". Each dot is a point of Google search interest in the word that day, state by state.",
      legend: [
        [ORANGE, "States named in the tweets"],
        [DIM, "Other states"],
      ],
      source: LIBERATE.source,
      build: figLiberate,
    },
    {
      caption:
        "What happened next, by the paper’s estimates: in Republican-majority counties of the three states, people moved about more and stayed at home less than comparable counties elsewhere, peaking on " +
        longDate(peak(MOBILITY.movement, 1)[0]) +
        ", then faded within a week.",
      legend: [
        [ORANGE, "Movement"],
        [BLUE, "Staying at home"],
        ["line", "Daily estimate; dots fill the 95% interval"],
      ],
      source: LIBERATE.source,
      build: figMobility,
    },
    {
      caption:
        "Each dot is a party: its press releases on the environment and energy, " +
        WEDGE.years[0] +
        "–" +
        WEDGE.years[1] +
        ", backing climate policy minus those opposing it, sized by how many it issued. Every party below zero is on the radical right.",
      legend: [
        ["line", "Family average"],
        ["note", "Parties with " + WEDGE.min_releases + " or more releases, in " + WEDGE.countries + " countries"],
      ],
      source: WEDGE.source,
      build: figWedge,
    },
    {
      caption:
        "Each dot is a GP practice in England that closed between " +
        CLOSURES.years[0] +
        " and " +
        CLOSURES.years[1] +
        ", appearing in the year it closed: " +
        num(CLOSURES.count) +
        " in all. The paper finds that closures like these raised support for the populist right.",
      legend: [
        [ORANGE, "A GP practice that closed"],
        ["line", "England"],
      ],
      source: CLOSURES.source,
      build: figClosures,
    },
    {
      caption:
        "What women and men tell YouGov are the most important issues, 2018–2021; each dot is a month of surveys. Women name " +
        POP_WOMEN.join(", ") +
        " more often, men " +
        listing(POP_MEN) +
        ". The paper finds women representatives follow these shifting priorities more closely online than men do.",
      legend: [
        [ORANGE, "Women"],
        [BLUE, "Men"],
        ["line", "Average over the period"],
      ],
      source: POP.source,
      build: figPop,
    },
    {
      caption:
        "PARTYPRESS again: what else parties’ press releases about energy talked about. Before the 2021–22 energy crisis, " +
        ENERGY.facts.climate_before +
        "% also addressed climate and " +
        ENERGY.facts.economy_before +
        "% the economy; afterwards, " +
        ENERGY.facts.climate_after +
        "% and " +
        ENERGY.facts.economy_after +
        "%.",
      legend: [
        [AQUA, "Also about climate and the environment"],
        [ORANGE, "Also about the economy"],
        ["line", "Three-quarter average; more dots, more energy releases"],
      ],
      source: ENERGY.source,
      build: figEnergy,
    },
    {
      caption:
        "Homes before the 2021–23 energy price shock: each dot is a " +
        EFFICIENCY.cell_km +
        " km square of England and Wales, by the average energy-efficiency rating of its homes: blue for the most efficient quarter of squares, orange for the least. The paper finds that support for the radical right rose most where homes were least efficient.",
      legend: [["ramp", "Most efficient quarter", "Least efficient quarter"]],
      source: EFFICIENCY.source,
      build: figEfficiency,
    },
    {
      caption:
        "Each dot is a member of Congress, placed by the share of their COVID‑19 tweets that opposed COVID‑19 policies: first " +
        COVID_PERIODS[0] +
        ", then " +
        COVID_PERIODS[1] +
        ". The median Republican went from " +
        COVID.facts.republican_median[0] +
        "% to " +
        COVID.facts.republican_median[1] +
        "%; the median Democrat stayed at or below " +
        Math.max.apply(null, COVID.facts.democrat_median) +
        "%.",
      legend: [
        [ORANGE, "Republicans"],
        [BLUE, "Democrats"],
        ["note", "Members with " + COVID.min_tweets + " or more COVID‑19 tweets in each period"],
      ],
      source: COVID.source,
      build: figOpposition,
    },
  ];

  /* ---------- the figures ---------- */
  // The builders below are numbered as the figures are shown (the order of FIGURES),
  // not as they appear in this file.
  // Each builder returns, for a W x H canvas:
  //   pts            [{x, y, r, w, c}] one per dot. w is the length of a rounded bar
  //                  (0 = a plain dot); c is a colour code; r = 0 hides a spare dot.
  //   stages         optional later steps, each {pts, at, move, delay}: once the dots
  //                  have arrived, at `at` ms (plus delay[i] for dot i) they travel to
  //                  that step's pts over `move` ms
  //   hold           optional ms to stay put after the last step (default HOLD)
  //   sweep          true if colours arrive in a left-to-right "reading" sweep
  //   under, over    functions (alpha, elapsed) drawing axes and labels below / above
  //   hit            function (x, y, elapsed) -> {x, y, lines} for the tooltip, or null

  function hidden(x, y) {
    return { x: x, y: y, r: 0, w: 0, c: MUTED };
  }
  function title(text, x, a, small) {
    ctx.font = theme.font(small ? 12 : 13);
    ctx.fillStyle = rgb(theme.text, a);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(text, x, 2);
  }
  // A label set on the chart, with a halo so it reads over dots and lines, and a
  // small dot in the series colour in front of it (text stays in the text colour).
  function directLabel(text, x, y, a, code, small, align) {
    ctx.font = theme.font(small ? 11 : 12, 600);
    ctx.textBaseline = "middle";
    var w = ctx.measureText(text).width;
    var x0 = align === "right" ? x - w - 10 : x;
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = rgb(theme.bg, a * 0.95);
    ctx.textAlign = "left";
    ctx.strokeText(text, x0 + 10, y);
    ctx.fillStyle = rgb(theme.text, a);
    ctx.fillText(text, x0 + 10, y);
    if (code !== undefined) {
      ctx.fillStyle = rgb(colorOf(code), a);
      ctx.beginPath();
      ctx.arc(x0 + 3.5, y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  function gridLines(ticks, py, left, right, a, strong) {
    ctx.lineWidth = 1;
    ticks.forEach(function (tick) {
      var y = Math.round(py(tick)) + 0.5;
      ctx.strokeStyle = tick === strong ? rgb(theme.textLight, a) : rgb(theme.muted, a * 0.55);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
    });
  }
  function yLabels(ticks, py, left, a, small, format) {
    ctx.font = theme.font(small ? 11 : 12);
    ctx.fillStyle = rgb(theme.textLight, a);
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    ticks.forEach(function (tick) {
      ctx.fillText(format(tick), left - 7, py(tick));
    });
  }
  function haloLine(points, color, width, a) {
    [
      [width * 2.2, rgb(theme.bg, a * 0.9)],
      [width, rgb(color, a)],
    ].forEach(function (pass) {
      ctx.lineWidth = pass[0];
      ctx.strokeStyle = pass[1];
      ctx.lineJoin = "round";
      ctx.beginPath();
      points.forEach(function (p, k) {
        ctx[k ? "lineTo" : "moveTo"](p[0], p[1]);
      });
      ctx.stroke();
    });
  }

  // 1. Press releases as lines of text; each mark coloured by the topic of its sentences.
  var markColor = (function () {
    var out = [];
    TOP_TOPICS.forEach(function (topic, k) {
      var n = Math.round((topic.share / 100) * TEXT_MARKS);
      for (var i = 0; i < n; i++) out.push(TOPIC_COLORS[k]);
    });
    while (out.length < TEXT_MARKS) out.push(MUTED);
    // Shuffle so the topics are scattered through the text, as they are in a real release.
    var mix = shuffledIndices(TEXT_MARKS, 7);
    return mix.map(function (i) {
      return out[i];
    });
  })();
  function figText(W, H) {
    var rand = mulberry32(11);
    var cols = W < 520 ? 3 : 4;
    var gap = W * 0.045;
    var colW = (W - gap * (cols - 1)) / cols;
    var perCol = Math.ceil(TEXT_MARKS / cols);
    var raw = [];
    var maxLines = 0;
    for (var c = 0; c < cols; c++) {
      var x = 0;
      var line = 0;
      var inPara = 0;
      for (var n = 0; n < perCol && raw.length < TEXT_MARKS; n++) {
        var len = colW * (0.06 + rand() * 0.12);
        if (x + len > colW) {
          x = 0;
          line += 1;
          inPara += 1;
          if (inPara >= 5 && rand() < 0.35) {
            line += 0.8;
            inPara = 0;
          }
        }
        raw.push({ col: c, x: x, line: line, len: len });
        x += len + colW * 0.03;
      }
      maxLines = Math.max(maxLines, line + 1);
    }
    var lh = Math.min(13, (H - 10) / maxLines);
    var th = Math.max(1.5, lh * 0.44);
    var top = (H - maxLines * lh) / 2 + lh / 2;
    var pts = new Array(N);
    order.text.forEach(function (i, n) {
      if (n >= raw.length) {
        pts[i] = hidden(((jitter[i] + 1) / 2) * W, H / 2);
        return;
      }
      var o = raw[n];
      pts[i] = { x: o.col * (colW + gap) + o.x + o.len / 2, y: top + o.line * lh, r: th / 2, w: Math.max(0, o.len - th), c: markColor[n] };
    });
    return { pts: pts, sweep: true };
  }

  // 2. Searches for "liberate" on a tile map of the United States: one square per state.
  // prettier-ignore
  var TILES = {
    AK: [0, 0], ME: [10, 0],
    WI: [5, 1], VT: [8, 1], NH: [9, 1],
    WA: [0, 2], ID: [1, 2], MT: [2, 2], ND: [3, 2], MN: [4, 2], IL: [5, 2], MI: [6, 2], NY: [8, 2], MA: [9, 2],
    OR: [0, 3], NV: [1, 3], WY: [2, 3], SD: [3, 3], IA: [4, 3], IN: [5, 3], OH: [6, 3], PA: [7, 3], NJ: [8, 3], CT: [9, 3], RI: [10, 3],
    CA: [0, 4], UT: [1, 4], CO: [2, 4], NE: [3, 4], MO: [4, 4], KY: [5, 4], WV: [6, 4], VA: [7, 4], MD: [8, 4], DE: [9, 4],
    AZ: [1, 5], NM: [2, 5], KS: [3, 5], AR: [4, 5], TN: [5, 5], NC: [6, 5], SC: [7, 5], DC: [8, 5],
    OK: [3, 6], LA: [4, 6], MS: [5, 6], AL: [6, 6], GA: [7, 6],
    HI: [0, 7], TX: [3, 7], FL: [8, 7],
  };
  var TILE_COLS = 11;
  var TILE_ROWS = 8;
  var MAP_STATES = STATES.filter(function (s) {
    return TILES[s[0]];
  });
  // Which dots sit in the three named states on the map: they carry on as the
  // "movement" estimates in the next figure.
  var inNamedState = (function () {
    var out = [];
    var next = 0;
    MAP_STATES.forEach(function (s) {
      var named = LIBERATE.named.indexOf(s[0]) >= 0;
      for (var q = 0; q < s[2] && next < N; q++) out[order.liberate[next++]] = named;
    });
    return out;
  })();
  function figLiberate(W, H) {
    var small = W < 520;
    var cell = Math.min((W - 4) / TILE_COLS, (H - 6) / TILE_ROWS);
    var x0 = (W - TILE_COLS * cell) / 2;
    var y0 = (H - TILE_ROWS * cell) / 2;
    // A full state (100) fills most of its square; the dots sit on a sunflower spiral.
    var spread = (cell * 0.43) / Math.sqrt(100);
    var tiles = MAP_STATES.map(function (s) {
      var at = TILES[s[0]];
      return {
        abbr: s[0],
        name: s[1],
        value: s[2],
        named: LIBERATE.named.indexOf(s[0]) >= 0,
        cx: x0 + (at[0] + 0.5) * cell,
        cy: y0 + (at[1] + 0.56) * cell,
      };
    });
    var pts = new Array(N);
    var next = 0;
    tiles.forEach(function (tile) {
      for (var q = 0; q < tile.value && next < N; q++) {
        var rad = spread * Math.sqrt(q + 0.5);
        var ang = q * 2.399963;
        pts[order.liberate[next++]] = {
          x: tile.cx + rad * Math.cos(ang),
          y: tile.cy + rad * Math.sin(ang),
          r: spread * 0.68,
          w: 0,
          c: tile.named ? ORANGE : DIM,
        };
      }
    });
    for (; next < N; next++) {
      var i = order.liberate[next];
      var home = tiles[Math.floor(((jitter[i] + 1) / 2) * tiles.length) % tiles.length];
      pts[i] = hidden(home.cx, home.cy);
    }
    return {
      pts: pts,
      under: function (a) {
        // A faint square for every state, so the map is there even where nobody searched.
        ctx.fillStyle = rgb(theme.muted, a * 0.2);
        tiles.forEach(function (tile) {
          var gapT = Math.max(1, cell * 0.04);
          ctx.fillRect(tile.cx - cell / 2 + gapT, tile.cy - cell * 0.56 + gapT, cell - 2 * gapT, cell - 2 * gapT);
        });
      },
      over: function (a) {
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        tiles.forEach(function (tile) {
          ctx.font = theme.font(small ? 8 : 10, tile.named ? 700 : 500);
          ctx.fillStyle = rgb(tile.named ? theme.text : theme.textLight, a);
          var lx = tile.cx - cell / 2 + Math.max(3, cell * 0.09);
          var ly = tile.cy - cell * 0.56 + Math.max(3, cell * 0.08);
          if (tile.value > 40) {
            // A full square's dots reach the label: give it a halo so it stays readable.
            ctx.lineJoin = "round";
            ctx.lineWidth = 3;
            ctx.strokeStyle = rgb(theme.bg, a);
            ctx.strokeText(tile.abbr, lx, ly);
          }
          ctx.fillText(tile.abbr, lx, ly);
        });
      },
      hit: function (mx, my) {
        var found = null;
        tiles.forEach(function (tile) {
          if (Math.abs(mx - tile.cx) <= cell / 2 && my >= tile.cy - cell * 0.56 && my <= tile.cy + cell * 0.44) found = tile;
        });
        if (!found) return null;
        return {
          x: found.cx,
          y: found.cy,
          ring: Math.max(8, spread * Math.sqrt(found.value) + 4),
          lines: [found.name, found.value ? "Search interest " + found.value + " (top state = 100)" : "Too few searches to register"],
        };
      },
    };
  }

  // 3. The article's estimates of what the tweets did to mobility in Republican-majority
  //    counties of the three states (its dynamic matrix-completion figure): one line per
  //    measure through the daily estimates, and dots filling each day's 95% interval.
  var MOB_SERIES = [
    { rows: MOBILITY.movement, color: ORANGE, label: "Movement" },
    { rows: MOBILITY.stay, color: BLUE, label: "Staying at home" },
  ];
  var MOB_DAYS = MOBILITY.movement.length;
  var MOB_PER = Math.min(36, Math.floor(N / (MOB_DAYS * 2))); // dots per day per measure
  var MOB_RANGE = (function () {
    var lo = 0;
    var hi = 0;
    MOB_SERIES.forEach(function (s) {
      s.rows.forEach(function (r) {
        lo = Math.min(lo, r[2]);
        hi = Math.max(hi, r[3]);
      });
    });
    return [Math.floor(lo / 2) * 2, Math.ceil(hi / 2) * 2];
  })();
  var MOB_FIRST = (function () {
    for (var t = 0; t < MOB_DAYS; t++) if (MOBILITY.movement[t][0] >= MOBILITY.first_treated) return t;
    return MOB_DAYS;
  })();
  // The dots from the named states on the map go to the movement estimates first.
  var mobilitySlot = (function () {
    var named = [];
    var other = [];
    order.mobility.forEach(function (i) {
      (inNamedState[i] ? named : other).push(i);
    });
    var out = [];
    var perSeries = MOB_DAYS * MOB_PER;
    named.concat(other).forEach(function (i, n) {
      out[i] = n < 2 * perSeries ? { series: n < perSeries ? 0 : 1, t: Math.floor((n % perSeries) / MOB_PER), j: n % MOB_PER } : null;
    });
    return out;
  })();
  function figMobility(W, H) {
    var small = W < 520;
    var left = small ? 30 : 34;
    var right = W - 4;
    var top = 30;
    var bottom = H - 28;
    var colW = (right - left) / MOB_DAYS;
    var lo = MOB_RANGE[0];
    var hi = MOB_RANGE[1];
    function px(t) {
      return left + (t + 0.5) * colW;
    }
    function py(v) {
      return bottom - ((v - lo) / (hi - lo)) * (bottom - top);
    }
    var pts = new Array(N);
    for (var i = 0; i < N; i++) {
      var slot = mobilitySlot[i];
      if (!slot) {
        pts[i] = hidden(left + ((jitter[i] + 1) / 2) * (right - left), py(0));
        continue;
      }
      var row = MOB_SERIES[slot.series].rows[slot.t];
      // Spread evenly from the lower to the upper bound of the interval.
      var v = row[2] + ((slot.j + 0.5 + jitter2(i) * 0.4) / MOB_PER) * (row[3] - row[2]);
      pts[i] = { x: px(slot.t) + jitter[i] * colW * 0.3, y: py(v), r: small ? 1.3 : 1.8, w: 0, c: MOB_SERIES[slot.series].color };
    }
    var ticks = [];
    for (var tick = lo; tick <= hi; tick += small ? 4 : 2) ticks.push(tick);
    var split = left + MOB_FIRST * colW;
    var dates = [];
    MOBILITY.movement.forEach(function (r, t) {
      if (t % (small ? 3 : 2) === 0)
        dates.push({
          x: px(t),
          label: new Date(r[0] + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
        });
    });
    return {
      pts: pts,
      under: function (a) {
        gridLines(ticks, py, left, right, a, 0);
        ctx.strokeStyle = rgb(theme.textLight, a);
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(Math.round(split) + 0.5, top);
        ctx.lineTo(Math.round(split) + 0.5, bottom);
        ctx.stroke();
        ctx.setLineDash([]);
      },
      over: function (a) {
        MOB_SERIES.forEach(function (s) {
          haloLine(
            s.rows.map(function (r, t) {
              return [px(t), py(r[1])];
            }),
            colorOf(s.color),
            2.5,
            a
          );
        });
        yLabels(ticks, py, left, a, small, function (v) {
          return v ? signed(v) : "0";
        });
        ctx.textBaseline = "top";
        ctx.textAlign = "center";
        dates.forEach(function (d) {
          ctx.fillText(d.label, d.x, bottom + 10);
        });
        ctx.textAlign = "left";
        ctx.fillText(small ? "Tweets" : "The tweets, 17 April", split + 6, top + 2);
        // Name each line beside its furthest point from zero.
        MOB_SERIES.forEach(function (s, k) {
          var p = peak(s.rows, k ? -1 : 1);
          var t = s.rows.indexOf(p);
          var y = k ? py(p[2]) + 12 : py(p[3]) - 10;
          directLabel(s.label, px(t), y, a, s.color, small, t > MOB_DAYS / 2 ? "right" : "left");
        });
        title(
          small ? "Estimated effect, Republican-majority counties" : "Estimated effect in the three states’ Republican-majority counties",
          small ? 0 : left,
          a,
          small
        );
      },
      hit: function (mx) {
        var t = Math.floor((mx - left) / colW);
        if (t < 0 || t >= MOB_DAYS) return null;
        var lines = [
          new Date(MOBILITY.movement[t][0] + "T00:00:00Z").toLocaleDateString("en-GB", {
            weekday: "short",
            day: "numeric",
            month: "long",
            timeZone: "UTC",
          }),
        ];
        MOB_SERIES.forEach(function (s) {
          var r = s.rows[t];
          lines.push(s.label + " " + signed(r[1], 1) + " (95% interval " + signed(r[2], 1) + " to " + signed(r[3], 1) + ")");
        });
        return { x: px(t), y: py(MOBILITY.movement[t][1]), lines: lines };
      },
    };
  }

  // 4. Each party's net support for climate policy in its press releases on the
  //    environment and energy (the CPS article's measure, by party rather than by
  //    family and half-year). One row per party family; dot area ~ press releases.
  var PARTIES = WEDGE.parties; // [name, country, family index, net %, releases]
  var WEDGE_LO = Math.min(
    -20,
    Math.floor(
      Math.min.apply(
        null,
        PARTIES.map(function (p) {
          return p[3];
        })
      ) / 20
    ) * 20
  );
  var WEDGE_MAX_N = Math.max.apply(
    null,
    PARTIES.map(function (p) {
      return p[4];
    })
  );
  function figWedge(W, H) {
    var small = W < 520;
    var left = small ? 8 : 10;
    var right = W - (small ? 12 : 16);
    var top = 30;
    var bottom = H - 26;
    var lo = WEDGE_LO;
    var hi = 100;
    var rows = WEDGE.families.length;
    var rowH = (bottom - top) / rows;
    var rMax = Math.min(rowH * 0.3, small ? 9 : 13);
    function px(v) {
      return left + ((v - lo) / (hi - lo)) * (right - left);
    }
    function rowY(f) {
      return top + f * rowH + rowH * 0.62;
    }
    // Place each family's parties on its row, nudging up or down where two would touch.
    var placed = PARTIES.map(function (p) {
      return { p: p, x: px(p[3]), r: Math.max(small ? 2.2 : 3, rMax * Math.sqrt(p[4] / WEDGE_MAX_N)), dy: 0 };
    });
    WEDGE.families.forEach(function (fam, f) {
      var inRow = placed
        .filter(function (o) {
          return o.p[2] === f;
        })
        .sort(function (a, b) {
          return b.r - a.r;
        });
      var done = [];
      inRow.forEach(function (o) {
        var limit = rowH * 0.34;
        for (var step = 0; step < 40; step++) {
          var dy = (step % 2 ? 1 : -1) * Math.ceil(step / 2) * 2;
          if (Math.abs(dy) > limit) break;
          var clash = done.some(function (q) {
            var dx = q.x - o.x;
            var d2 = q.dy - dy;
            return dx * dx + d2 * d2 < Math.pow(q.r + o.r + 1, 2);
          });
          if (!clash) {
            o.dy = dy;
            break;
          }
        }
        done.push(o);
      });
    });
    var pts = new Array(N);
    order.wedge.forEach(function (i, n) {
      var o = placed[n];
      pts[i] = o
        ? { x: o.x, y: rowY(o.p[2]) + o.dy, r: o.r, w: 0, c: WEDGE_COLORS[o.p[2]] }
        : hidden(px(0) + jitter[i] * 30, rowY(Math.floor(((jitter2(i) + 1) / 2) * rows) % rows));
    });
    var ticks = [];
    for (var v = lo; v <= hi; v += small ? 40 : 20) ticks.push(v);
    if (ticks.indexOf(0) < 0) ticks.push(0);
    return {
      pts: pts,
      under: function (a) {
        ctx.lineWidth = 1;
        ticks.forEach(function (tick) {
          var x = Math.round(px(tick)) + 0.5;
          ctx.strokeStyle = tick === 0 ? rgb(theme.textLight, a) : rgb(theme.muted, a * 0.55);
          ctx.beginPath();
          ctx.moveTo(x, top + 6);
          ctx.lineTo(x, bottom);
          ctx.stroke();
        });
        // Each family's average: a short upright mark across its row.
        ctx.lineWidth = 2;
        ctx.strokeStyle = rgb(theme.textLight, a);
        WEDGE.family_means.forEach(function (mean, f) {
          var x = Math.round(px(mean)) + 0.5;
          ctx.beginPath();
          ctx.moveTo(x, rowY(f) - rowH * 0.36);
          ctx.lineTo(x, rowY(f) + rowH * 0.36);
          ctx.stroke();
        });
      },
      over: function (a) {
        WEDGE.families.forEach(function (fam, f) {
          ctx.font = theme.font(small ? 11 : 12, 600);
          ctx.textBaseline = "middle";
          ctx.textAlign = "left";
          var y = top + f * rowH + (small ? 7 : 8);
          ctx.fillStyle = rgb(colorOf(WEDGE_COLORS[f]), a);
          ctx.beginPath();
          ctx.arc(left + 3.5, y, 3.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = rgb(theme.text, a);
          ctx.fillText(fam, left + 12, y);
        });
        ctx.font = theme.font(small ? 11 : 12);
        ctx.fillStyle = rgb(theme.textLight, a);
        ctx.textBaseline = "top";
        ticks.forEach(function (tick) {
          // The outermost labels line up with the ends of the axis rather than overhang them.
          ctx.textAlign = tick === lo ? "left" : tick === hi ? "right" : "center";
          ctx.fillText(tick ? signed(tick) + "%" : "0", tick === lo ? 0 : tick === hi ? W : px(tick), bottom + 8);
        });
        if (!small) {
          ctx.textAlign = "right";
          ctx.fillText("← against", px(0) - 6, top + 4);
          ctx.textAlign = "left";
          ctx.fillText("in favour →", px(0) + 6, top + 4);
        }
        title(small ? "Net support for climate policy" : "Press releases backing climate policy, minus those opposing it", 0, a, small);
      },
      hit: function (mx, my) {
        var best = null;
        placed.forEach(function (o) {
          var dx = o.x - mx;
          var dy = rowY(o.p[2]) + o.dy - my;
          var d = Math.sqrt(dx * dx + dy * dy) - o.r;
          if (d < 10 && (!best || d < best.d)) best = { d: d, o: o };
        });
        if (!best) return null;
        var p = best.o.p;
        return {
          x: best.o.x,
          y: rowY(p[2]) + best.o.dy,
          ring: best.o.r + 4,
          lines: [p[0] + " (" + p[1] + ")", signed(p[3]) + "% net support, from " + num(p[4]) + " press releases"],
        };
      },
    };
  }

  // 5. GP practice closures on a map of England (coordinates in km on the British
  //    grid), appearing year by year.
  var MAP_W = 0;
  var MAP_H = 0;
  CLOSURES.outline.concat([PRACTICES]).forEach(function (ring) {
    ring.forEach(function (p) {
      MAP_W = Math.max(MAP_W, p[0]);
      MAP_H = Math.max(MAP_H, p[1]);
    });
  });
  var YEAR_MS = 420;
  var CLOSURE_START = MOVE + STAGGER * 0.4;
  var CLOSURE_YEARS = CLOSURES.years[1] - CLOSURES.years[0] + 1;
  var closedBy = (function () {
    var out = [];
    var total = 0;
    for (var y = CLOSURES.years[0]; y <= CLOSURES.years[1]; y++) {
      total += CLOSURES.by_year[y] || 0;
      out.push(total);
    }
    return out;
  })();
  function figClosures(W, H) {
    var small = W < 520;
    var scale = Math.min((W - 8) / MAP_W, (H - 10) / MAP_H);
    var x0 = (W - MAP_W * scale) / 2;
    var y0 = (H + MAP_H * scale) / 2;
    function px(km) {
      return x0 + km * scale;
    }
    function py(km) {
      return y0 - km * scale;
    }
    var rand = mulberry32(13);
    var pts = new Array(N);
    var full = new Array(N);
    var delay = new Array(N);
    order.closures.forEach(function (i, n) {
      var p = PRACTICES[n];
      if (!p) {
        pts[i] = full[i] = hidden(px(MAP_W / 2), py(MAP_H / 2));
        delay[i] = 0;
        return;
      }
      pts[i] = { x: px(p[0]), y: py(p[1]), r: 0, w: 0, c: ORANGE };
      full[i] = { x: px(p[0]), y: py(p[1]), r: small ? 1.25 : 1.75, w: 0, c: ORANGE };
      delay[i] = (p[2] - CLOSURES.years[0] + rand() * 0.85) * YEAR_MS;
    });
    function yearAt(elapsed) {
      return clamp(Math.floor((elapsed - CLOSURE_START) / YEAR_MS), -1, CLOSURE_YEARS - 1);
    }
    return {
      pts: pts,
      stages: [{ pts: full, at: CLOSURE_START, move: 420, delay: delay }],
      hold: 4200,
      under: function (a) {
        ctx.beginPath();
        CLOSURES.outline.forEach(function (ring) {
          ring.forEach(function (p, k) {
            ctx[k ? "lineTo" : "moveTo"](px(p[0]), py(p[1]));
          });
          ctx.closePath();
        });
        ctx.fillStyle = rgb(theme.muted, a * 0.16);
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.lineJoin = "round";
        ctx.strokeStyle = rgb(theme.textLight, a * 0.8);
        ctx.stroke();
      },
      over: function (a, elapsed) {
        var k = yearAt(elapsed);
        if (k < 0) return;
        var done = k === CLOSURE_YEARS - 1 && elapsed > CLOSURE_START + CLOSURE_YEARS * YEAR_MS + 300;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.font = theme.font(small ? 22 : 30, 600);
        ctx.fillStyle = rgb(theme.text, a);
        ctx.fillText(done ? CLOSURES.years[0] + "–" + String(CLOSURES.years[1]).slice(2) : String(CLOSURES.years[0] + k), 0, 0);
        ctx.font = theme.font(small ? 11 : 13);
        ctx.fillStyle = rgb(theme.textLight, a);
        ctx.fillText(num(closedBy[k]) + (done ? " practices closed" : " closed so far"), 0, small ? 28 : 38);
      },
    };
  }

  // 6. What women and men name as the most important issues (YouGov trackers used in
  //    the PoP article): one row per issue, a panel per country, a dot per month.
  var POP_COUNTRIES = [
    { key: "us", name: "United States", note: "pick one issue" },
    { key: "uk", name: "United Kingdom", note: "pick up to three" },
  ].map(function (c) {
    var d = POP[c.key];
    var most = 0;
    d.months.forEach(function (row) {
      row.slice(1).forEach(function (wm) {
        most = Math.max(most, wm[0], wm[1]);
      });
    });
    c.data = d;
    c.max = Math.ceil(most / 10) * 10;
    c.step = c.max > 50 ? 20 : 10;
    return c;
  });
  function figPop(W, H) {
    var small = W < 520;
    var labelW = small ? 70 : 96;
    var gap = small ? 14 : 30;
    var top = small ? 42 : 46;
    var bottom = H - 22;
    var panelW = (W - labelW - gap - 6) / 2;
    var rowH = (bottom - top) / ISSUES.length;
    function panelX(c) {
      return labelW + c * (panelW + gap);
    }
    function px(c, v) {
      return panelX(c) + (v / POP_COUNTRIES[c].max) * panelW;
    }
    function rowY(row) {
      return top + (row + 0.5) * rowH;
    }
    function subY(row, g) {
      return rowY(row) + (g ? 1 : -1) * rowH * 0.17;
    }
    var pts = new Array(N);
    var n = 0;
    POP_COUNTRIES.forEach(function (country, c) {
      country.data.months.forEach(function (month) {
        POP_ORDER.forEach(function (k, row) {
          [0, 1].forEach(function (g) {
            var i = order.pop[n++];
            pts[i] = { x: px(c, month[1 + k][g]), y: subY(row, g) + jitter[i] * rowH * 0.1, r: small ? 1.25 : 1.8, w: 0, c: g ? BLUE : ORANGE };
          });
        });
      });
    });
    for (; n < N; n++) {
      var i = order.pop[n];
      pts[i] = hidden(labelW + ((jitter[i] + 1) / 2) * (W - labelW), rowY(Math.floor(((jitter2(i) + 1) / 2) * ISSUES.length) % ISSUES.length));
    }
    return {
      pts: pts,
      under: function (a) {
        ctx.lineWidth = 1;
        POP_COUNTRIES.forEach(function (country, c) {
          for (var v = 0; v <= country.max; v += country.step) {
            var x = Math.round(px(c, v)) + 0.5;
            ctx.strokeStyle = v === 0 ? rgb(theme.textLight, a * 0.8) : rgb(theme.muted, a * 0.55);
            ctx.beginPath();
            ctx.moveTo(x, top);
            ctx.lineTo(x, bottom);
            ctx.stroke();
          }
        });
      },
      over: function (a) {
        // Each group's average: a short upright mark through its row of dots.
        ctx.lineWidth = 2;
        ctx.strokeStyle = rgb(theme.text, a);
        POP_COUNTRIES.forEach(function (country, c) {
          POP_ORDER.forEach(function (k, row) {
            [0, 1].forEach(function (g) {
              var x = Math.round(px(c, country.data.means[k][g])) + 0.5;
              ctx.beginPath();
              ctx.moveTo(x, subY(row, g) - rowH * 0.13);
              ctx.lineTo(x, subY(row, g) + rowH * 0.13);
              ctx.stroke();
            });
          });
        });
        ctx.textBaseline = "middle";
        ctx.textAlign = "left";
        ctx.font = theme.font(small ? 11 : 12, 600);
        ctx.fillStyle = rgb(theme.text, a);
        POP_ORDER.forEach(function (k, row) {
          ctx.fillText(ISSUES[k], 0, rowY(row));
        });
        POP_COUNTRIES.forEach(function (country, c) {
          ctx.textBaseline = "top";
          ctx.textAlign = "left";
          ctx.font = theme.font(small ? 11 : 12, 600);
          ctx.fillStyle = rgb(theme.text, a);
          ctx.fillText(country.name, panelX(c), small ? 20 : 22);
          var w = ctx.measureText(country.name).width;
          ctx.font = theme.font(small ? 10 : 11);
          ctx.fillStyle = rgb(theme.textLight, a);
          if (!small) ctx.fillText(" (" + country.note + ")", panelX(c) + w, 23);
          ctx.textAlign = "center";
          ctx.font = theme.font(small ? 10 : 11);
          // No label at the top of the scale: it would run into the next panel's zero.
          for (var v = 0; v < country.max; v += country.step * (small ? 2 : 1)) {
            ctx.fillText(v + "%", px(c, v), bottom + 6);
          }
        });
        title(small ? "Most important issues, by gender" : "Share of women and men naming each issue among the most important", 0, a, small);
      },
      hit: function (mx, my) {
        var row = Math.floor((my - top) / rowH);
        var c = mx < panelX(1) - gap / 2 ? 0 : 1;
        if (row < 0 || row >= ISSUES.length || mx < labelW - 10) return null;
        var country = POP_COUNTRIES[c];
        var k = POP_ORDER[row];
        var m = country.data.means[k];
        return {
          x: px(c, (m[0] + m[1]) / 2),
          y: rowY(row),
          ring: 0.1,
          lines: [
            ISSUES[k] + ", " + country.name,
            "Women " + m[0].toFixed(1) + "%, men " + m[1].toFixed(1) + "% on average",
            country.data.months.length + " months from " + monthYear(country.data.months[0][0] + "-01"),
          ],
        };
      },
    };
  }

  // 7. What else energy press releases talk about (the PARTYPRESS article's Figure 2b).
  //    For each quarter: of the releases about energy, the share also about climate and
  //    the share also about the economy. Bold lines are three-quarter centred averages
  //    (counts pooled), as in the article; the dots sit at the quarterly values, more of
  //    them in quarters with more energy releases.
  var QUARTERS = ENERGY.quarters; // [quarter start, energy releases, also climate, also economy]
  var ENERGY_SERIES = [
    { column: 2, color: AQUA, label: "Climate and environment" },
    { column: 3, color: ORANGE, label: "The economy" },
  ];
  function pooledShare(column, t, half) {
    var top = 0;
    var den = 0;
    for (var k = Math.max(0, t - half); k <= Math.min(QUARTERS.length - 1, t + half); k++) {
      top += QUARTERS[k][column];
      den += QUARTERS[k][1];
    }
    return den ? (100 * top) / den : null;
  }
  // Dots per quarter in proportion to its energy releases, split evenly between the two series.
  var energyCellOfDot = (function () {
    var total = sum(
      QUARTERS.map(function (q) {
        return q[1];
      })
    );
    var out = [];
    var owed = 0;
    QUARTERS.forEach(function (q, t) {
      owed += (q[1] / total) * N;
      while (out.length < Math.round(owed) && out.length < N) out.push({ t: t, series: out.length % 2 });
    });
    while (out.length < N) out.push({ t: QUARTERS.length - 1, series: out.length % 2 });
    return out;
  })();
  var ENERGY_MAX = (function () {
    var most = 0;
    QUARTERS.forEach(function (q) {
      if (q[1]) most = Math.max(most, (100 * q[2]) / q[1], (100 * q[3]) / q[1]);
    });
    // Leave a band of headroom above the highest point for the event labels.
    return Math.ceil((most + 8) / 10) * 10;
  })();
  // Where the two averages are furthest apart: the place to name them.
  var ENERGY_LABEL_AT = (function () {
    var best = 0;
    var at = 0;
    QUARTERS.forEach(function (q, t) {
      var d = pooledShare(2, t, 1) - pooledShare(3, t, 1);
      if (d > best) {
        best = d;
        at = t;
      }
    });
    return at;
  })();
  function figEnergy(W, H) {
    var small = W < 520;
    var left = small ? 35 : 38;
    var right = W - 4;
    var top = 30;
    var bottom = H - 28;
    var T = QUARTERS.length;
    var colW = (right - left) / T;
    var day = 864e5;
    var start = Date.parse(QUARTERS[0][0] + "T00:00:00Z");
    var end = Date.parse(QUARTERS[T - 1][0] + "T00:00:00Z") + 91 * day;
    function px(t) {
      return left + (t + 0.5) * colW;
    }
    function pxDate(iso) {
      return left + ((Date.parse(iso + "T00:00:00Z") - start) / (end - start)) * (right - left);
    }
    function py(v) {
      return bottom - (v / ENERGY_MAX) * (bottom - top);
    }
    function share(series, t) {
      return QUARTERS[t][1] ? (100 * QUARTERS[t][ENERGY_SERIES[series].column]) / QUARTERS[t][1] : 0;
    }
    var pts = new Array(N);
    order.energy.forEach(function (i, n) {
      var cell = energyCellOfDot[n];
      pts[i] = {
        x: px(cell.t) + jitter[i] * colW * 0.42,
        y: py(share(cell.series, cell.t)) + jitter2(i) * 3,
        r: small ? 1.3 : 1.9,
        w: 0,
        c: ENERGY_SERIES[cell.series].color,
      };
    });
    var ticks = [];
    for (var v = 0; v <= ENERGY_MAX; v += small ? 20 : 10) ticks.push(v);
    var years = [];
    QUARTERS.forEach(function (q, t) {
      var year = +q[0].slice(0, 4);
      if (q[0].slice(5, 7) === "01" && year % 2 === 0) years.push({ label: String(year), x: left + t * colW });
    });
    return {
      pts: pts,
      under: function (a) {
        gridLines(ticks, py, left, right, a);
        // The two events the article marks.
        ctx.strokeStyle = rgb(theme.textLight, a);
        ctx.setLineDash([4, 4]);
        ENERGY.events.forEach(function (event) {
          var x = Math.round(pxDate(event[0])) + 0.5;
          ctx.beginPath();
          ctx.moveTo(x, top);
          ctx.lineTo(x, bottom);
          ctx.stroke();
        });
        ctx.setLineDash([]);
      },
      over: function (a) {
        ENERGY_SERIES.forEach(function (series) {
          haloLine(
            QUARTERS.map(function (q, t) {
              return [px(t), py(pooledShare(series.column, t, 1))];
            }),
            colorOf(series.color),
            2.75,
            a
          );
        });
        yLabels(ticks, py, left, a, small, function (v) {
          return v ? v + "%" : "0";
        });
        ctx.textBaseline = "top";
        ctx.textAlign = "left";
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgb(theme.textLight, a);
        years.forEach(function (yr) {
          ctx.beginPath();
          ctx.moveTo(yr.x + 0.5, bottom + 4);
          ctx.lineTo(yr.x + 0.5, bottom + 10);
          ctx.stroke();
          ctx.fillText(yr.label, yr.x + 5, bottom + 10);
        });
        // Event names, one each side of its line so they do not collide.
        ctx.textBaseline = "top";
        ENERGY.events.forEach(function (event, k) {
          ctx.textAlign = k ? "left" : "right";
          ctx.fillText(small ? event[1].split(" ").slice(0, 2).join(" ") : event[1], pxDate(event[0]) + (k ? 6 : -6), top + 4);
        });
        var t = ENERGY_LABEL_AT;
        directLabel(ENERGY_SERIES[0].label, px(t), py(pooledShare(2, t, 1)) - 16, a, ENERGY_SERIES[0].color, small, "left");
        directLabel(ENERGY_SERIES[1].label, px(t), py(pooledShare(3, t, 1)) + 16, a, ENERGY_SERIES[1].color, small, "left");
        title(small ? "Share of energy press releases" : "Share of press releases about energy that also address…", small ? 0 : left, a, small);
      },
      hit: function (mx) {
        var t = Math.floor((mx - left) / colW);
        var q = QUARTERS[t];
        if (!q || !q[1]) return null;
        var quarter = q[0].slice(0, 4) + " Q" + (Math.floor((+q[0].slice(5, 7) - 1) / 3) + 1);
        return {
          x: px(t),
          y: py(Math.max(share(0, t), share(1, t))),
          lines: [
            quarter + ": " + num(q[1]) + " releases about energy",
            Math.round(share(0, t)) + "% also about climate and the environment",
            Math.round(share(1, t)) + "% also about the economy",
          ],
        };
      },
    };
  }

  // 8. Energy efficiency of homes before the 2021-23 price shock (the energy bills
  //    paper's LSOA map), pooled into grid squares: one dot per square.
  var GRID_W = 0;
  var GRID_H = 0;
  CELLS.forEach(function (c) {
    GRID_W = Math.max(GRID_W, c[0] + 1);
    GRID_H = Math.max(GRID_H, c[1] + 1);
  });
  function figEfficiency(W, H) {
    var small = W < 520;
    var step = Math.min((W - 8) / GRID_W, (H - 8) / GRID_H);
    var x0 = (W - GRID_W * step) / 2 + step / 2;
    var y0 = (H + GRID_H * step) / 2 - step / 2;
    var pts = new Array(N);
    var spots = [];
    order.efficiency.forEach(function (i, n) {
      var c = CELLS[n];
      if (!c) {
        pts[i] = hidden(W / 2 + jitter[i] * GRID_W * step * 0.3, H / 2 + jitter2(i) * GRID_H * step * 0.3);
        return;
      }
      var spot = { x: x0 + c[0] * step, y: y0 - c[1] * step, c: c };
      spots.push(spot);
      pts[i] = { x: spot.x, y: spot.y, r: step * (small ? 0.4 : 0.38), w: 0, c: RAMP - ratingClass(c[2]) };
    });
    return {
      pts: pts,
      hit: function (mx, my) {
        var best = null;
        spots.forEach(function (s) {
          var d = Math.abs(s.x - mx) + Math.abs(s.y - my);
          if (d < step * 1.2 && (!best || d < best.d)) best = { d: d, s: s };
        });
        if (!best) return null;
        var v = best.s.c[2];
        return {
          x: best.s.x,
          y: best.s.y,
          ring: step * 0.7,
          lines: [
            "Average energy rating " + "ABCDEFG".charAt(Math.round(v) - 1) + " (" + v.toFixed(1) + ", A = 1 to G = 7)",
            "In " + QUARTERS_OF[ratingClass(v)] + " of squares",
          ],
        };
      },
    };
  }

  // 9. Each member of Congress's opposition to COVID-19 policies on Twitter, in two
  //    periods (the Political Communication article's measure): a dot histogram per
  //    party, members stacked in bands of the share of their COVID tweets opposing the
  //    policies. The dots move from the first period to the second.
  var COVID_SLIDE = MOVE + STAGGER + 1300;
  var COVID_MOVE = 1500;
  function figOpposition(W, H) {
    var small = W < 520;
    var band = small ? 10 : 5; // % per column
    var bins = 100 / band;
    var left = small ? 2 : 4;
    var right = W - (small ? 4 : 8);
    var top = 40;
    var bottom = H - 24;
    var rowH = (bottom - top) / 2;
    var binW = (right - left) / bins;
    var s = small ? 5 : 7;
    var perRow = Math.max(1, Math.floor((binW - 2) / s));
    function base(party) {
      return top + party * rowH - 6;
    }
    function px(v) {
      return left + (v / 100) * (right - left);
    }
    function binOf(v) {
      return Math.min(bins - 1, Math.floor(v / band));
    }
    function layoutPeriod(k) {
      var out = [];
      var stacks = {};
      MEMBERS.map(function (m, n) {
        return { m: m, n: n };
      })
        .sort(function (a, b) {
          return a.m[1 + k] - b.m[1 + k] || a.n - b.n;
        })
        .forEach(function (o) {
          var key = o.m[0] + ":" + binOf(o.m[1 + k]);
          var j = (stacks[key] = (stacks[key] || 0) + 1) - 1;
          var col = j % perRow;
          var lift = Math.floor(j / perRow);
          out[o.n] = {
            x: left + binOf(o.m[1 + k]) * binW + (binW - perRow * s) / 2 + (col + 0.5) * s,
            y: base(o.m[0]) - (lift + 0.5) * s,
            r: s * 0.38,
            w: 0,
            c: o.m[0] === 1 ? ORANGE : BLUE,
          };
        });
      return { at: out, stacks: stacks };
    }
    var first = layoutPeriod(0);
    var second = layoutPeriod(1);
    var pts = new Array(N);
    var later = new Array(N);
    var delay = new Array(N);
    order.covid.forEach(function (i, n) {
      if (n < MEMBERS.length) {
        pts[i] = first.at[n];
        later[i] = second.at[n];
        delay[i] = ((jitter[i] + 1) / 2) * 500;
      } else {
        pts[i] = later[i] = hidden(px(50) + jitter[i] * 60, base(1 + (i % 2)));
        delay[i] = 0;
      }
    });
    var parties = [
      [1, "Republicans", COVID.facts.republicans, COVID.facts.republican_median],
      [2, "Democrats", COVID.facts.democrats, COVID.facts.democrat_median],
    ];
    function progress(elapsed) {
      return smooth(COVID_SLIDE, COVID_SLIDE + COVID_MOVE + 500, elapsed);
    }
    return {
      pts: pts,
      stages: [{ pts: later, at: COVID_SLIDE, move: COVID_MOVE, delay: delay }],
      hold: 5200,
      under: function (a) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgb(theme.muted, a * 0.55);
        [25, 50, 75].forEach(function (v) {
          var x = Math.round(px(v)) + 0.5;
          ctx.beginPath();
          ctx.moveTo(x, top + 14);
          ctx.lineTo(x, bottom - 6);
          ctx.stroke();
        });
        ctx.strokeStyle = rgb(theme.textLight, a);
        parties.forEach(function (p) {
          var y = Math.round(base(p[0])) + 0.5;
          ctx.beginPath();
          ctx.moveTo(left, y);
          ctx.lineTo(right, y);
          ctx.stroke();
        });
      },
      over: function (a, elapsed) {
        var t = progress(elapsed);
        ctx.textBaseline = "top";
        ctx.font = theme.font(small ? 10 : 11);
        parties.forEach(function (p) {
          var y = base(p[0]);
          // Scale under the bottom row only (the gridlines carry it up).
          ctx.fillStyle = rgb(theme.textLight, a);
          if (p[0] === 2)
            [0, 25, 50, 75, 100].forEach(function (v) {
              ctx.textAlign = v === 0 ? "left" : v === 100 ? "right" : "center";
              ctx.fillText(v + "%", px(v), y + 4);
            });
          // The median: where it is now, and (once moved) where it was.
          [0, 1].forEach(function (k) {
            var alpha = k ? t : 1;
            if (alpha <= 0.01) return;
            var x = px(p[3][k] === 100 ? 99.5 : p[3][k]);
            ctx.lineWidth = 2;
            ctx.strokeStyle = rgb(k || t < 0.5 ? theme.text : theme.textLight, a * alpha);
            if (!k && t >= 0.5) ctx.setLineDash([2, 2]);
            ctx.beginPath();
            ctx.moveTo(Math.round(x) + 0.5, y - rowH + 22);
            ctx.lineTo(Math.round(x) + 0.5, y);
            ctx.stroke();
            ctx.setLineDash([]);
          });
          ctx.textAlign = "left";
          ctx.font = theme.font(small ? 11 : 12, 600);
          ctx.fillStyle = rgb(theme.text, a);
          ctx.fillText(p[1] + " (" + p[2] + ")", 0, y - rowH + 8);
          ctx.font = theme.font(small ? 10 : 11);
        });
        // Which period is on show, crossfading as the dots move.
        ctx.textAlign = "right";
        ctx.textBaseline = "top";
        ctx.font = theme.font(small ? 12 : 14, 600);
        [0, 1].forEach(function (k) {
          var alpha = k ? t : 1 - t;
          if (alpha <= 0.01) return;
          ctx.fillStyle = rgb(theme.text, a * alpha);
          ctx.fillText(COVID_PERIODS[k], right, small ? 18 : 20);
        });
        ctx.font = theme.font(small ? 10 : 11);
        ctx.fillStyle = rgb(theme.textLight, a);
        ctx.fillText(
          t >= 0.5 ? "Upright line: median (dashed: " + COVID.periods[0][0].slice(0, 4) + ")" : "Upright line: median",
          right,
          small ? 34 : 38
        );
        title(
          small ? "Share of COVID‑19 tweets opposing the policies" : "Share of each member’s COVID‑19 tweets that opposed COVID‑19 policies",
          0,
          a,
          small
        );
      },
      hit: function (mx, my, elapsed) {
        var k = progress(elapsed) >= 0.5 ? 1 : 0;
        var layoutK = k ? second : first;
        var party = my < base(1) + 4 ? 1 : 2;
        var b = Math.floor((mx - left) / binW);
        if (b < 0 || b >= bins || my < top - 10) return null;
        var count = layoutK.stacks[party + ":" + b] || 0;
        return {
          x: left + (b + 0.5) * binW,
          y: base(party) - Math.max(1, Math.ceil(count / perRow)) * s - 2,
          ring: 0.1,
          lines: [
            (party === 1 ? "Republicans" : "Democrats") + ", " + COVID_PERIODS[k],
            count + " member" + (count === 1 ? "" : "s") + " with " + b * band + "–" + (b + 1) * band + "% of COVID tweets opposed",
          ],
        };
      },
    };
  }

  /* ---------- theme ---------- */

  var theme = {};
  function readTheme() {
    var cs = getComputedStyle(root);
    theme.series = SERIES.map(function (n) {
      return parseColor(cs.getPropertyValue("--series-" + n));
    });
    theme.muted = parseColor(cs.getPropertyValue("--dot-muted-color"));
    theme.text = parseColor(cs.getPropertyValue("--global-text-color"));
    theme.textLight = parseColor(cs.getPropertyValue("--global-text-color-light"));
    theme.bg = parseColor(cs.getPropertyValue("--global-bg-color"));
    // The energy map's scale: blue for the most efficient quarter of squares, orange for
    // the least, the outer quarters strong and the inner ones pale. "Strong" is deeper
    // on a light page and brighter on a dark one. Checked with the dataviz palette
    // validator (neighbouring steps at least 17 apart under colour-blind simulation).
    var b = theme.series[BLUE];
    var o = theme.series[ORANGE];
    var dark = theme.bg[0] + theme.bg[1] + theme.bg[2] < 384;
    theme.ramp = dark
      ? [b, mix(theme.bg, b, 0.55), mix(theme.bg, o, 0.55), o]
      : [mix(b, theme.text, 0.35), mix(theme.bg, b, 0.65), mix(theme.bg, o, 0.65), mix(o, theme.text, 0.35)];
    var family = cs.fontFamily || "sans-serif";
    theme.font = function (px, weight) {
      return (weight || 500) + " " + px + "px " + family;
    };
  }
  function colorOf(code) {
    if (code <= RAMP) return theme.ramp[RAMP - code];
    return code === MUTED ? theme.muted : code === INK ? theme.text : code === DIM ? theme.textLight : theme.series[code];
  }
  function cssColor(code) {
    if (code <= RAMP) return rgb(theme.ramp[RAMP - code]); // the legend is redrawn when the theme changes
    return code === MUTED
      ? "var(--dot-muted-color)"
      : code === INK
        ? "var(--global-text-color)"
        : code === DIM
          ? "var(--global-text-color-light)"
          : "var(--series-" + SERIES[code] + ")";
  }

  /* ---------- state ---------- */

  var dots = [];
  for (var d = 0; d < N; d++) dots.push({ x: 0, y: 0, r: 0, w: 0, col: [200, 200, 200], ox: 0, oy: 0, sx: 0, sy: 0, sr: 0, sw: 0 });
  var delay = (function () {
    var rand = mulberry32(5);
    return dots.map(function () {
      return rand() * STAGGER;
    });
  })();

  var W = 0;
  var H = 0;
  var figs = [];
  var current = 0;
  var previous = -1;
  var startedAt = 0; // when the current figure started arriving
  var held = null; // while paused: the moment of the figure it is held at
  var now = 0;
  var lastFrame = 0;
  var playing = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var visible = true;
  var pointer = null;
  var raf = 0;
  var forceDraw = true;
  var settleUntil = 0;
  var tipShown = false;

  function layout() {
    var rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return false;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width;
    H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    figs = FIGURES.map(function (fig) {
      var f = fig.build(W, H);
      // When the last dot has reached the last step.
      f.end = MOVE + STAGGER;
      (f.stages || []).forEach(function (s) {
        var most = s.delay ? Math.max.apply(null, s.delay) : 0;
        f.end = Math.max(f.end, s.at + s.move + most);
      });
      f.last = f.stages ? f.stages[f.stages.length - 1].pts : f.pts;
      return f;
    });
    return true;
  }

  function elapsedNow() {
    return held !== null ? held : now - startedAt;
  }

  function targetColor(i, p, fig, elapsed) {
    var to = colorOf(p.c);
    if (!fig.sweep || p.c === MUTED) return to;
    // The text starts grey and is "read" left to right: coded sentences take their colour.
    var read = playing ? clamp((elapsed - MOVE - 300) / 2600, 0, 1) * 1.2 : 1.2;
    var m = smooth(0, 0.12, read - p.x / W);
    return mix(theme.muted, to, m);
  }

  // Straight to the end of the current figure (paused, reduced motion, a resize).
  function snap() {
    var fig = figs[current];
    var at = fig.end + 300;
    dots.forEach(function (dot, i) {
      var p = fig.last[i];
      dot.x = dot.sx = p.x;
      dot.y = dot.sy = p.y;
      dot.r = dot.sr = p.r;
      dot.w = dot.sw = p.w;
      dot.col = targetColor(i, p, fig, at + HOLD).slice();
    });
    startedAt = now - at;
    if (!playing) held = at;
    previous = -1;
    forceDraw = true;
  }

  function goTo(index, animate) {
    if (index === current && animate) return;
    previous = current;
    current = (index + figs.length) % figs.length;
    if (animate) {
      dots.forEach(function (dot) {
        dot.sx = dot.x;
        dot.sy = dot.y;
        dot.sr = dot.r;
        dot.sw = dot.w;
      });
      startedAt = now;
    } else {
      snap();
    }
    updateChrome();
    forceDraw = true;
  }

  // Caption, legend and source for one figure.
  function describe(index) {
    var fig = FIGURES[index];
    captionEl.textContent = fig.caption;

    legendEl.textContent = "";
    fig.legend.forEach(function (item) {
      var chip = document.createElement("span");
      chip.className = "hero-figure__key";
      if (item[0] === "ramp") {
        // A sequential scale: its low label, one swatch per step, its high label.
        chip.appendChild(document.createTextNode(item[1]));
        theme.ramp.forEach(function (step, k) {
          var swatch = document.createElement("i");
          swatch.style.background = cssColor(RAMP - k);
          chip.appendChild(swatch);
        });
        chip.appendChild(document.createTextNode(item[2]));
        legendEl.appendChild(chip);
        return;
      }
      if (item[0] === "note") {
        // A plain remark about what is shown: no swatch, as it matches no mark.
        chip.appendChild(document.createTextNode(item[1]));
        legendEl.appendChild(chip);
        return;
      }
      var swatch = document.createElement("i");
      if (item[0] === "line") swatch.className = "is-line";
      else swatch.style.background = cssColor(item[0]);
      chip.appendChild(swatch);
      chip.appendChild(document.createTextNode(item[1]));
      legendEl.appendChild(chip);
    });

    sourceEl.textContent = "From ";
    var link = document.createElement("a");
    link.href = fig.source.url;
    link.textContent = fig.source.label;
    sourceEl.appendChild(link);
  }

  // The text blocks differ in length from figure to figure. Keep the page below from
  // moving: on a wide screen each block gets the height of its longest version; on a
  // phone, where they stack, the caption area as a whole does, so the text sits
  // together and any spare room falls at the end.
  var narrowQuery = window.matchMedia("(max-width: 575.98px)");
  function reserve() {
    var blocks = [captionEl, legendEl, sourceEl];
    var narrow = narrowQuery.matches;
    var tallest = [0, 0, 0];
    var whole = 0;
    figcaptionEl.style.minHeight = "";
    blocks.forEach(function (el) {
      el.style.minHeight = narrow ? "0px" : "";
    });
    FIGURES.forEach(function (fig, index) {
      describe(index);
      blocks.forEach(function (el, k) {
        tallest[k] = Math.max(tallest[k], el.getBoundingClientRect().height);
      });
      whole = Math.max(whole, figcaptionEl.getBoundingClientRect().height);
    });
    if (narrow) figcaptionEl.style.minHeight = Math.ceil(whole) + "px";
    else
      blocks.forEach(function (el, k) {
        el.style.minHeight = Math.ceil(tallest[k]) + "px";
      });
    describe(current);
  }

  function updateChrome() {
    describe(current);
    Array.prototype.forEach.call(pagerEl.children, function (btn, i) {
      if (i === current) btn.setAttribute("aria-current", "true");
      else btn.removeAttribute("aria-current");
    });
    pauseBtn.textContent = playing ? "Pause" : "Play";
    pauseBtn.setAttribute("aria-label", playing ? "Pause the animation" : "Play the animation");
  }

  /* ---------- drawing ---------- */

  function frame() {
    raf = 0;
    now = performance.now(); // one clock everywhere (rAF timestamps can lag it)
    var dt = Math.min(64, now - lastFrame || 16);
    lastFrame = now;
    var elapsed = elapsedNow();
    var fig = figs[current];

    // Don't move on while someone is reading a value.
    if (playing && elapsed > fig.end + (fig.hold || HOLD) && !(pointer && tipShown)) {
      goTo(current + 1, true);
      elapsed = 0;
      fig = figs[current];
    }

    // Once everything has settled and nobody is poking at it, stop repainting.
    var settling = forceDraw || pointer || now < settleUntil || (held === null && elapsed < fig.end + 3600);
    if (settling) draw(fig, elapsed, dt);
    forceDraw = false;
    if (visible && (playing || settling)) raf = requestAnimationFrame(frame);
  }

  function draw(fig, elapsed, dt) {
    ctx.clearRect(0, 0, W, H);
    var k = 1 - Math.exp(-dt / 110);
    var arrived = elapsed >= fig.end;
    var shown = smooth(MOVE * 0.75, MOVE + STAGGER + 250, elapsed);
    var leaving = previous >= 0 && elapsed < 320 ? 1 - elapsed / 320 : 0;
    // Where a figure can report values, pointing reads one out and the dots hold still.
    var tip = pointer && arrived && fig.hit ? fig.hit(pointer.x, pointer.y, elapsed) : null;
    var pushing = pointer && !fig.hit;
    tipShown = !!tip;
    var stages = fig.stages || [];
    var prev = previous >= 0 ? figs[previous] : null;

    if (fig.under) fig.under(shown, elapsed);
    if (leaving && prev.under) prev.under(leaving, prev.end + HOLD);

    for (var i = 0; i < N; i++) {
      var dot = dots[i];
      var p = fig.pts[i];
      var e = ease(clamp((elapsed - delay[i]) / MOVE, 0, 1));
      dot.x = dot.sx + (p.x - dot.sx) * e;
      dot.y = dot.sy + (p.y - dot.sy) * e;
      dot.r = dot.sr + (p.r - dot.sr) * e;
      dot.w = dot.sw + (p.w - dot.sw) * e;
      // Later steps carry on from where the one before ended.
      for (var s = 0; s < stages.length; s++) {
        var st = stages[s];
        var es = ease(clamp((elapsed - st.at - (st.delay ? st.delay[i] : 0)) / st.move, 0, 1));
        if (es <= 0) break;
        var q = st.pts[i];
        dot.x += (q.x - dot.x) * es;
        dot.y += (q.y - dot.y) * es;
        dot.r += (q.r - dot.r) * es;
        dot.w += (q.w - dot.w) * es;
        p = q;
      }

      // A spare dot keeps its last colour while it shrinks away, and takes its new
      // one as it grows back, so nothing flashes grey in between.
      if (p.r > 0) {
        var tc = targetColor(i, p, fig, elapsed);
        dot.col[0] += (tc[0] - dot.col[0]) * k;
        dot.col[1] += (tc[1] - dot.col[1]) * k;
        dot.col[2] += (tc[2] - dot.col[2]) * k;
      }
      if (dot.r < 0.05) continue;

      // Elsewhere, dots lean away from the pointer and spring back.
      var tx = 0;
      var ty = 0;
      if (pushing) {
        var dx = dot.x - pointer.x;
        var dy = dot.y - pointer.y;
        var dist = Math.sqrt(dx * dx + dy * dy) || 1;
        if (dist < 80) {
          var push = (1 - dist / 80) * 16;
          tx = (dx / dist) * push;
          ty = (dy / dist) * push;
        }
      }
      dot.ox += (tx - dot.ox) * k * 1.4;
      dot.oy += (ty - dot.oy) * k * 1.4;

      var x = dot.x + dot.ox;
      var y = dot.y + dot.oy;
      if (dot.w > 0.5) {
        ctx.strokeStyle = rgb(dot.col);
        ctx.lineCap = "round";
        ctx.lineWidth = dot.r * 2;
        ctx.beginPath();
        ctx.moveTo(x - dot.w / 2, y);
        ctx.lineTo(x + dot.w / 2, y);
        ctx.stroke();
        ctx.lineCap = "butt";
      } else {
        ctx.fillStyle = rgb(dot.col);
        ctx.beginPath();
        ctx.arc(x, y, dot.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Labels fade in once the dots have arrived, and out as they leave.
    if (fig.over) fig.over(shown, elapsed);
    if (leaving && prev.over) prev.over(leaving, prev.end + HOLD);
    if (tip) drawTip(tip);
  }

  function drawTip(tip) {
    var widths = tip.lines.map(function (line, n) {
      ctx.font = theme.font(12, n ? 500 : 600);
      return ctx.measureText(line).width;
    });
    var ring = tip.ring || 6.5;
    var w = Math.max.apply(null, widths) + 18;
    var h = tip.lines.length * 17 + 11;
    var bx = clamp(tip.x - w / 2, 1, W - w - 1);
    var by = tip.y - ring - h - 6;
    if (by < 1) by = Math.min(H - h - 1, tip.y + ring + 8);

    if (ring > 1) {
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = rgb(theme.text);
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, ring, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = rgb(theme.bg, 0.96);
    ctx.strokeStyle = rgb(theme.textLight);
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(Math.round(bx) + 0.5, Math.round(by) + 0.5, Math.round(w), h, 4);
    else ctx.rect(Math.round(bx) + 0.5, Math.round(by) + 0.5, Math.round(w), h);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    tip.lines.forEach(function (line, n) {
      ctx.font = theme.font(12, n ? 500 : 600);
      ctx.fillStyle = rgb(n ? theme.textLight : theme.text);
      ctx.fillText(line, bx + 9, by + 7 + n * 17);
    });
  }

  function kick() {
    if (!raf && visible) {
      lastFrame = 0;
      raf = requestAnimationFrame(frame);
    }
  }

  /* ---------- wiring ---------- */

  FIGURES.forEach(function (fig, i) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hero-figure__step";
    btn.setAttribute("aria-label", "Figure " + (i + 1) + ": " + fig.caption);
    btn.addEventListener("click", function () {
      goTo(i, playing);
      kick();
    });
    pagerEl.appendChild(btn);
  });

  pauseBtn.addEventListener("click", function () {
    now = performance.now();
    playing = !playing;
    if (playing) {
      // Resume where it stopped, but give a finished figure a moment before moving on.
      var fig = figs[current];
      startedAt = now - Math.min(held === null ? 0 : held, fig.end + (fig.hold || HOLD) - 900);
      held = null;
    } else {
      held = now - startedAt;
    }
    updateChrome();
    forceDraw = true;
    settleUntil = now + 1500;
    kick();
  });

  function track(ev) {
    var rect = canvas.getBoundingClientRect();
    pointer = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    kick();
  }
  canvas.addEventListener("pointermove", track);
  canvas.addEventListener("pointerdown", track);
  ["pointerleave", "pointercancel"].forEach(function (name) {
    canvas.addEventListener(name, function () {
      pointer = null;
      forceDraw = true;
      settleUntil = performance.now() + 1500;
      kick();
    });
  });

  function relayout() {
    if (!layout()) return;
    reserve();
    now = performance.now();
    snap();
    kick();
  }

  // "/#figure-3" opens on that figure, paused (handy for linking to or checking one).
  var linked = /^#figure-(\d)$/.exec(window.location.hash);
  if (linked && +linked[1] >= 1 && +linked[1] <= FIGURES.length) {
    current = +linked[1] - 1;
    playing = false;
  }

  readTheme();
  if (layout()) {
    now = performance.now();
    snap();
    // Open on the first figure, still grey, and let it be "read" straight away.
    if (playing) {
      startedAt = now - MOVE;
      dots.forEach(function (dot) {
        dot.col = theme.muted.slice();
      });
    }
  }
  updateChrome();
  reserve();
  kick();

  if ("ResizeObserver" in window) {
    var lastW = W;
    new ResizeObserver(function () {
      var w = canvas.getBoundingClientRect().width;
      if (Math.abs(w - lastW) < 1) return;
      lastW = w;
      relayout();
    }).observe(canvas);
  } else {
    window.addEventListener("resize", relayout);
  }

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting && !document.hidden;
      if (visible) kick();
    }).observe(canvas);
  }
  document.addEventListener("visibilitychange", function () {
    visible = !document.hidden;
    if (visible) kick();
  });

  // Light/dark toggle: re-read the palette.
  new MutationObserver(function () {
    readTheme();
    describe(current); // the ramp legend's swatches are computed colours
    forceDraw = true;
    kick();
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function () {
      reserve(); // text wraps differently once the web font is in
      forceDraw = true;
      kick();
    });
  }
})();
