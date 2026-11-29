/*
 * Homepage figure: dots that rearrange themselves into six small charts, one
 * for each of six pieces of the site owner's work, each drawn from that work's
 * own data.
 *
 *   1  PARTYPRESS working paper      press releases as text, coloured by topic
 *   2  APSR 2024 (elite cues)        searches for "liberate" by US state
 *   3  Comparative Political Studies party families' positions on climate policy
 *   4  APSR 2026 (NHS)               one dot per GP practice that closed, on a map
 *   5  PARTYPRESS working paper      what else energy releases talk about (Fig. 2b)
 *   6  Political Communication 2024  opposition to COVID policies, by party
 *
 * The numbers live in _data/hero_figure.json, built by bin/build-hero-data.py and
 * inlined into the page by _layouts/home.liquid. Styles: _sass/_custom.scss
 * (.hero-figure). Colors: the --series-* CSS variables in _sass/_themes.scss.
 *
 * Behaviour: autoplays unless the visitor prefers reduced motion; pauses when
 * off-screen or in a background tab; a pager and a Pause button give control;
 * pointing at a dot, state or fortnight shows its value where the figure has one.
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
  if (!PRESS || !WEDGE || !ENERGY || !CLOSURES || !LIBERATE || !COVID) return;

  // Colour codes: an index into the five series colours, or one of these three.
  var MUTED = -1; // pale grey: background marks
  var INK = -2; // text colour
  var DIM = -3; // secondary text colour: data marks that are not highlighted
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
  function rgb(c, a) {
    return "rgba(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + "," + (a === undefined ? 1 : a) + ")";
  }
  function num(n) {
    return n.toLocaleString("en-GB");
  }
  /* ---------- how many dots, and what they stand for ---------- */

  var PRACTICES = CLOSURES.points; // [km east, km north]
  var STATES = LIBERATE.states; // [abbreviation, name, search interest]
  var SEARCHES = STATES.reduce(function (sum, s) {
    return sum + s[2];
  }, 0);
  var FORTNIGHTS = COVID.series; // [date, [mean %, standard error, members] Republicans, same for Democrats]
  var TEXT_MARKS = 1000; // marks in the text figure

  // Enough dots for the largest figure; the others shrink their spares to nothing.
  var N = Math.max(TEXT_MARKS, PRACTICES.length, SEARCHES);
  TEXT_MARKS = Math.min(TEXT_MARKS, N);

  // Each figure deals the dots out in its own shuffled order, so that a dot's next
  // job is unrelated to its last one and the transitions mix thoroughly.
  var order = {
    text: shuffledIndices(N, 42),
    wedge: shuffledIndices(N, 29),
    energy: shuffledIndices(N, 20261129),
    closures: shuffledIndices(N, 3),
    liberate: shuffledIndices(N, 17),
    covid: shuffledIndices(N, 5),
  };
  var jitter = (function () {
    var rand = mulberry32(99);
    var out = [];
    for (var i = 0; i < N; i++) out.push(rand() * 2 - 1);
    return out;
  })();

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
        namedStates.slice(0, -1).join(", ") +
        " and " +
        namedStates[namedStates.length - 1] +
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
        "Press releases backing climate policy, minus those opposing it, by party family. Only the radical right is against, in every half-year since " +
        (+WEDGE.facts.radical_negative_after.slice(0, 4) + (WEDGE.facts.radical_negative_after.slice(5, 7) > "06" ? 1 : 0)) +
        ". From " +
        num(WEDGE.releases) +
        " releases on the environment and energy in " +
        WEDGE.countries +
        " countries.",
      legend: WEDGE.families
        .map(function (fam, k) {
          return [WEDGE_COLORS[k], fam.name];
        })
        .concat([["line", "Half-year average; more dots, more releases"]]),
      source: WEDGE.source,
      build: figWedge,
    },
    {
      caption:
        "Each dot is a GP practice in England that closed between " +
        CLOSURES.years[0] +
        " and " +
        CLOSURES.years[1] +
        ": " +
        num(CLOSURES.count) +
        " of them. The paper finds that closures like these raised support for the populist right.",
      legend: [
        [ORANGE, "A GP practice that closed"],
        ["line", "England"],
      ],
      source: CLOSURES.source,
      build: figClosures,
    },
    {
      caption:
        "PARTYPRESS again: what else parties\u2019 press releases about energy talked about. Before the 2021\u201322 energy crisis, " +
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
        "The share of Congress members\u2019 COVID\u201119 tweets that opposed COVID\u201119 policies. The Republican average rose from about " +
        COVID.facts.republican_2020 +
        "% in mid-2020 to " +
        COVID.facts.republican_2022 +
        "% in early 2022; the Democratic average stayed near " +
        COVID.facts.democrat_all +
        "%.",
      legend: [
        [ORANGE, "Republicans"],
        [BLUE, "Democrats"],
        ["line", "Party average; dots show \u00b11 standard error"],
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
  //   sweep          true if colours arrive in a left-to-right "reading" sweep
  //   under, over    functions (alpha) drawing axes and labels below / above the dots
  //   hit            function (x, y) -> {x, y, lines} for the tooltip, or null

  function hidden(x, y) {
    return { x: x, y: y, r: 0, w: 0, c: MUTED };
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

  // 3. Party families' positions on climate policy (the article's Figure 2). One line
  //    per family through its half-year averages; each average also gets a cluster of
  //    dots, more of them where the family put out more press releases.
  var WEDGE_CELLS = []; // one per family per half-year that has press releases
  WEDGE.families.forEach(function (fam, f) {
    fam.values.forEach(function (v, t) {
      if (v !== null && fam.n[t] > 0) WEDGE_CELLS.push({ f: f, t: t, value: v, n: fam.n[t] });
    });
  });
  // Every cell gets one dot; the rest are shared out by number of releases.
  var wedgeCellOfDot = (function () {
    var total = WEDGE_CELLS.reduce(function (sum, c) {
      return sum + c.n;
    }, 0);
    var spare = Math.max(0, N - WEDGE_CELLS.length);
    var exact = WEDGE_CELLS.map(function (c) {
      return (c.n / total) * spare;
    });
    var counts = exact.map(function (v) {
      return 1 + Math.floor(v);
    });
    var left =
      N -
      counts.reduce(function (a, b) {
        return a + b;
      }, 0);
    exact
      .map(function (v, k) {
        return { k: k, rem: v - Math.floor(v) };
      })
      .sort(function (a, b) {
        return b.rem - a.rem;
      })
      .slice(0, Math.max(0, left))
      .forEach(function (o) {
        counts[o.k] += 1;
      });
    var out = [];
    counts.forEach(function (count, k) {
      for (var q = 0; q < count && out.length < N; q++) out.push(k);
    });
    return out;
  })();
  var WEDGE_RANGE = (function () {
    var lo = 0;
    var hi = 0;
    WEDGE_CELLS.forEach(function (c) {
      lo = Math.min(lo, c.value);
      hi = Math.max(hi, c.value);
    });
    return [Math.floor(lo / 20) * 20, Math.ceil(hi / 20) * 20];
  })();
  function figWedge(W, H) {
    var small = W < 520;
    var left = small ? 40 : 44;
    var right = W - 4;
    var top = 30;
    var bottom = H - 28;
    var T = WEDGE.dates.length;
    var colW = (right - left) / T;
    var lo = WEDGE_RANGE[0];
    var hi = WEDGE_RANGE[1];
    function px(t) {
      return left + (t + 0.5) * colW;
    }
    function py(v) {
      return bottom - ((v - lo) / (hi - lo)) * (bottom - top);
    }
    var pts = new Array(N);
    order.wedge.forEach(function (i, n) {
      var cell = WEDGE_CELLS[wedgeCellOfDot[n]];
      if (!cell) {
        pts[i] = hidden(left + ((jitter[i] + 1) / 2) * (right - left), py(0));
        return;
      }
      // Spread across the half-year, with a few pixels of scatter around the average.
      var along = jitter[(i * 7 + 13) % N];
      pts[i] = { x: px(cell.t) + jitter[i] * colW * 0.4, y: py(cell.value) + along * 3, r: small ? 1.3 : 2, w: 0, c: WEDGE_COLORS[cell.f] };
    });
    var ticks = [];
    for (var v = lo; v <= hi; v += small ? 40 : 20) ticks.push(v);
    // Each half-year is labelled by the day it ends; mark every second January.
    var years = [];
    WEDGE.dates.forEach(function (date, t) {
      var year = +date.slice(0, 4);
      if (date.slice(5, 7) === "01" && year % 2 === 0) years.push({ label: String(year), x: px(t) });
    });
    function drawLine(f, a) {
      var radical = f === 0;
      [
        [radical ? 6 : 4.5, rgb(theme.bg, a * 0.9)],
        [radical ? 3 : 1.75, rgb(colorOf(WEDGE_COLORS[f]), a)],
      ].forEach(function (pass) {
        ctx.lineWidth = pass[0];
        ctx.strokeStyle = pass[1];
        ctx.lineJoin = "round";
        ctx.beginPath();
        var started = false;
        WEDGE.families[f].values.forEach(function (value, t) {
          if (value === null) return;
          ctx[started ? "lineTo" : "moveTo"](px(t), py(value));
          started = true;
        });
        ctx.stroke();
      });
    }
    return {
      pts: pts,
      under: function (a) {
        ctx.lineWidth = 1;
        ticks.forEach(function (tick) {
          var y = Math.round(py(tick)) + 0.5;
          // The zero line matters here: above it a family is in favour, below it against.
          ctx.strokeStyle = tick === 0 ? rgb(theme.textLight, a) : rgb(theme.muted, a * 0.55);
          ctx.beginPath();
          ctx.moveTo(left, y);
          ctx.lineTo(right, y);
          ctx.stroke();
        });
      },
      over: function (a) {
        for (var f = WEDGE.families.length - 1; f >= 0; f--) drawLine(f, a);
        ctx.font = theme.font(small ? 11 : 12);
        ctx.fillStyle = rgb(theme.textLight, a);
        ctx.textBaseline = "middle";
        ctx.textAlign = "right";
        ticks.forEach(function (tick) {
          ctx.fillText(tick ? (tick < 0 ? "\u2212" : "") + Math.abs(tick) + "%" : "0", left - 7, py(tick));
        });
        ctx.textBaseline = "top";
        ctx.textAlign = "center";
        years.forEach(function (yr) {
          ctx.fillText(yr.label, yr.x, bottom + 10);
        });
        ctx.font = theme.font(small ? 12 : 13);
        ctx.fillStyle = rgb(theme.text, a);
        ctx.textAlign = "left";
        ctx.fillText(
          small ? "Net support for climate policy" : "Press releases backing climate policy, minus those opposing it",
          small ? 0 : left,
          2
        );
      },
      hit: function (mx, my) {
        var t = Math.floor((mx - left) / colW);
        var best = null;
        WEDGE_CELLS.forEach(function (cell) {
          if (cell.t !== t) return;
          var d = Math.abs(py(cell.value) - my);
          if (!best || d < best.d) best = { d: d, cell: cell };
        });
        if (!best) return null;
        var end = new Date(WEDGE.dates[t] + "T00:00:00Z");
        return {
          x: px(t),
          y: py(best.cell.value),
          lines: [
            WEDGE.families[best.cell.f].name +
              ", half-year to " +
              end.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }),
            (best.cell.value < 0 ? "\u2212" : "+") +
              Math.abs(best.cell.value).toFixed(0) +
              "% net support, from " +
              num(best.cell.n) +
              " press releases",
          ],
        };
      },
    };
  }

  // 5. What else energy press releases talk about (the PARTYPRESS article's Figure 2b).
  //    For each quarter: of the releases about energy, the share also about climate and
  //    the share also about the economy. Bold lines are three-quarter centred averages
  //    (counts pooled), as in the article; the dots sit at the quarterly values, more of
  //    them in quarters with more energy releases.
  var QUARTERS = ENERGY.quarters; // [quarter start, energy releases, also climate, also economy]
  var ENERGY_SERIES = [
    { column: 2, color: AQUA, label: "climate" },
    { column: 3, color: ORANGE, label: "the economy" },
  ];
  function pooledShare(column, t, half) {
    var num = 0;
    var den = 0;
    for (var k = Math.max(0, t - half); k <= Math.min(QUARTERS.length - 1, t + half); k++) {
      num += QUARTERS[k][column];
      den += QUARTERS[k][1];
    }
    return den ? (100 * num) / den : null;
  }
  // Dots per quarter in proportion to its energy releases, split evenly between the two series.
  var energyCellOfDot = (function () {
    var total = QUARTERS.reduce(function (sum, q) {
      return sum + q[1];
    }, 0);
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
      var along = jitter[(i * 7 + 13) % N];
      pts[i] = {
        x: px(cell.t) + jitter[i] * colW * 0.42,
        y: py(share(cell.series, cell.t)) + along * 3,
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
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgb(theme.muted, a * 0.55);
        ticks.forEach(function (tick) {
          var y = Math.round(py(tick)) + 0.5;
          ctx.beginPath();
          ctx.moveTo(left, y);
          ctx.lineTo(right, y);
          ctx.stroke();
        });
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
          [
            [5.5, rgb(theme.bg, a * 0.9)],
            [2.75, rgb(colorOf(series.color), a)],
          ].forEach(function (pass) {
            ctx.lineWidth = pass[0];
            ctx.strokeStyle = pass[1];
            ctx.lineJoin = "round";
            ctx.beginPath();
            QUARTERS.forEach(function (q, t) {
              ctx[t ? "lineTo" : "moveTo"](px(t), py(pooledShare(series.column, t, 1)));
            });
            ctx.stroke();
          });
        });
        ctx.font = theme.font(small ? 11 : 12);
        ctx.fillStyle = rgb(theme.textLight, a);
        ctx.textBaseline = "middle";
        ctx.textAlign = "right";
        ticks.forEach(function (tick) {
          ctx.fillText(tick ? tick + "%" : "0", left - 7, py(tick));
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
        ctx.font = theme.font(small ? 12 : 13);
        ctx.fillStyle = rgb(theme.text, a);
        ctx.textAlign = "left";
        ctx.fillText(small ? "Share of energy press releases" : "Share of press releases about energy that also address\u2026", small ? 0 : left, 2);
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

  // 4. GP practice closures on a map of England (coordinates in km on the British grid).
  var MAP_W = 0;
  var MAP_H = 0;
  CLOSURES.outline.concat([PRACTICES]).forEach(function (ring) {
    ring.forEach(function (p) {
      MAP_W = Math.max(MAP_W, p[0]);
      MAP_H = Math.max(MAP_H, p[1]);
    });
  });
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
    var pts = new Array(N);
    order.closures.forEach(function (i, n) {
      var p = PRACTICES[n];
      pts[i] = p ? { x: px(p[0]), y: py(p[1]), r: small ? 1.25 : 1.75, w: 0, c: ORANGE } : hidden(px(MAP_W / 2), py(MAP_H / 2));
    });
    return {
      pts: pts,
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
    };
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
  function figLiberate(W, H) {
    var small = W < 520;
    var cell = Math.min((W - 4) / TILE_COLS, (H - 6) / TILE_ROWS);
    var x0 = (W - TILE_COLS * cell) / 2;
    var y0 = (H - TILE_ROWS * cell) / 2;
    // A full state (100) fills most of its square; the dots sit on a sunflower spiral.
    var spread = (cell * 0.43) / Math.sqrt(100);
    var tiles = STATES.filter(function (s) {
      return TILES[s[0]];
    }).map(function (s) {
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

  // 6. Opposition to COVID-19 policies by party, fortnight by fortnight (the article's
  //    Figure 2). The line is the party average; the dots fill the band one standard
  //    error either side of it, a share of the dots for every party in every fortnight.
  var BANDS = []; // one per party per fortnight that has data
  FORTNIGHTS.forEach(function (row, t) {
    [1, 2].forEach(function (party) {
      if (row[party]) BANDS.push({ t: t, party: party, mean: row[party][0], sem: row[party][1] });
    });
  });
  var OPPOSITION_MAX = (function () {
    var most = 0;
    BANDS.forEach(function (band) {
      most = Math.max(most, band.mean + band.sem);
    });
    return Math.ceil(most / 20) * 20;
  })();
  function figOpposition(W, H) {
    var small = W < 520;
    var left = small ? 40 : 42;
    var right = W - 4;
    var top = 30;
    var bottom = H - 28;
    var colW = (right - left) / FORTNIGHTS.length;
    function px(t) {
      return left + (t + 0.5) * colW;
    }
    function py(v) {
      return bottom - (clamp(v, 0, OPPOSITION_MAX) / OPPOSITION_MAX) * (bottom - top);
    }
    var pts = new Array(N);
    order.covid.forEach(function (i, n) {
      var band = BANDS[n % BANDS.length];
      // Two independent offsets per dot: across the fortnight, and up or down the band.
      var across = jitter[i];
      var along = jitter[(i * 7 + 13) % N];
      pts[i] = {
        x: px(band.t) + across * colW * 0.42,
        y: py(band.mean + along * band.sem),
        r: small ? 1.3 : 1.9,
        w: 0,
        c: band.party === 1 ? ORANGE : BLUE,
      };
    });
    var ticks = [];
    for (var v = 0; v <= OPPOSITION_MAX; v += 20) ticks.push(v);
    var day = 864e5;
    var start = Date.parse(FORTNIGHTS[0][0] + "T00:00:00Z");
    var years = [];
    for (var y = +FORTNIGHTS[0][0].slice(0, 4); y <= +FORTNIGHTS[FORTNIGHTS.length - 1][0].slice(0, 4); y++) {
      years.push({ label: String(y), x: left + Math.max(0, (Date.UTC(y, 0, 1) - start) / (COVID.period_days * day)) * colW });
    }
    function drawLine(party, a) {
      // A halo in the background colour first, so the average reads through its own dots.
      [
        [5, rgb(theme.bg, a * 0.9)],
        [2.25, rgb(theme.series[party === 1 ? ORANGE : BLUE], a)],
      ].forEach(function (pass) {
        ctx.lineWidth = pass[0];
        ctx.strokeStyle = pass[1];
        ctx.lineJoin = "round";
        ctx.beginPath();
        var started = false;
        FORTNIGHTS.forEach(function (row, t) {
          if (!row[party]) return;
          ctx[started ? "lineTo" : "moveTo"](px(t), py(row[party][0]));
          started = true;
        });
        ctx.stroke();
      });
    }
    return {
      pts: pts,
      under: function (a) {
        ctx.lineWidth = 1;
        ctx.strokeStyle = rgb(theme.muted, a * 0.55);
        ticks.forEach(function (tick) {
          var yy = Math.round(py(tick)) + 0.5;
          ctx.beginPath();
          ctx.moveTo(left, yy);
          ctx.lineTo(right, yy);
          ctx.stroke();
        });
      },
      over: function (a) {
        drawLine(2, a);
        drawLine(1, a);
        ctx.font = theme.font(small ? 11 : 12);
        ctx.fillStyle = rgb(theme.textLight, a);
        ctx.textBaseline = "middle";
        ctx.textAlign = "right";
        ticks.forEach(function (tick) {
          ctx.fillText(tick ? tick + "%" : "0", left - 7, py(tick));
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
        ctx.font = theme.font(small ? 12 : 13);
        ctx.fillStyle = rgb(theme.text, a);
        ctx.fillText(
          small
            ? "Share of COVID\u201119 tweets opposing the policies"
            : "Share of a member\u2019s COVID\u201119 tweets that oppose COVID\u201119 policies",
          small ? 0 : left,
          2
        );
      },
      hit: function (mx) {
        var t = Math.floor((mx - left) / colW);
        var row = FORTNIGHTS[t];
        if (!row) return null;
        var from = new Date(start + t * COVID.period_days * day);
        var lines = ["Fortnight from " + from.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })];
        [
          [1, "Republicans"],
          [2, "Democrats"],
        ].forEach(function (party) {
          var cell = row[party[0]];
          if (cell) lines.push(party[1] + " " + cell[0].toFixed(1) + "% (" + cell[2] + " members tweeting)");
        });
        var anchor = row[1] || row[2];
        return anchor ? { x: px(t), y: py(anchor[0]), lines: lines } : null;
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
    var family = cs.fontFamily || "sans-serif";
    theme.font = function (px, weight) {
      return (weight || 500) + " " + px + "px " + family;
    };
  }
  function colorOf(code) {
    return code === MUTED ? theme.muted : code === INK ? theme.text : code === DIM ? theme.textLight : theme.series[code];
  }
  function cssColor(code) {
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
  var now = 0;
  var lastFrame = 0;
  var playing = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var visible = true;
  var pointer = null;
  var raf = 0;
  var forceDraw = true;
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
      return fig.build(W, H);
    });
    return true;
  }

  function targetColor(i, fig, elapsed) {
    var p = fig.pts[i];
    var to = colorOf(p.c);
    if (!fig.sweep || p.c === MUTED) return to;
    // The text starts grey and is "read" left to right: coded sentences take their colour.
    var read = playing ? clamp((elapsed - MOVE - 300) / 2600, 0, 1) * 1.2 : 1.2;
    var m = smooth(0, 0.12, read - p.x / W);
    var from = theme.muted;
    return [from[0] + (to[0] - from[0]) * m, from[1] + (to[1] - from[1]) * m, from[2] + (to[2] - from[2]) * m];
  }

  function snap() {
    var fig = figs[current];
    dots.forEach(function (dot, i) {
      var p = fig.pts[i];
      dot.x = dot.sx = p.x;
      dot.y = dot.sy = p.y;
      dot.r = dot.sr = p.r;
      dot.w = dot.sw = p.w;
      dot.col = targetColor(i, fig, MOVE + STAGGER + HOLD).slice();
    });
    startedAt = now - (MOVE + STAGGER);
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
    captionEl.textContent = "";
    var b = document.createElement("b");
    b.textContent = "Figure " + (index + 1) + ".";
    captionEl.appendChild(b);
    captionEl.appendChild(document.createTextNode(" " + fig.caption));

    legendEl.textContent = "";
    fig.legend.forEach(function (item) {
      var chip = document.createElement("span");
      chip.className = "hero-figure__key";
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

  // The three text blocks differ in length from figure to figure. Give each the
  // height of its longest version at this width, so the page below never moves.
  function reserve() {
    var blocks = [captionEl, legendEl, sourceEl];
    var tallest = [0, 0, 0];
    blocks.forEach(function (el) {
      el.style.minHeight = "";
    });
    FIGURES.forEach(function (fig, index) {
      describe(index);
      blocks.forEach(function (el, k) {
        tallest[k] = Math.max(tallest[k], el.getBoundingClientRect().height);
      });
    });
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
    var elapsed = now - startedAt;
    var fig = figs[current];
    var arrived = elapsed > MOVE + STAGGER;

    // Don't move on while someone is reading a value.
    if (playing && elapsed > MOVE + STAGGER + HOLD && !(pointer && tipShown)) {
      goTo(current + 1, true);
      elapsed = 0;
      fig = figs[current];
      arrived = false;
    }

    // Once everything has settled and nobody is poking at it, stop repainting.
    var settling = !arrived || pointer || elapsed < MOVE + STAGGER + 3600 || forceDraw;
    if (settling) draw(fig, elapsed, dt, arrived);
    forceDraw = false;
    if (visible && (playing || settling)) raf = requestAnimationFrame(frame);
  }

  function draw(fig, elapsed, dt, arrived) {
    ctx.clearRect(0, 0, W, H);
    var k = 1 - Math.exp(-dt / 110);
    var shown = smooth(MOVE * 0.75, MOVE + STAGGER + 250, elapsed);
    var leaving = previous >= 0 && elapsed < 320 ? 1 - elapsed / 320 : 0;
    // Where a figure can report values, pointing reads one out and the dots hold still.
    var tip = pointer && arrived && fig.hit ? fig.hit(pointer.x, pointer.y) : null;
    var pushing = pointer && !fig.hit;
    tipShown = !!tip;

    if (fig.under) fig.under(shown);
    if (leaving && figs[previous].under) figs[previous].under(leaving);

    for (var i = 0; i < N; i++) {
      var dot = dots[i];
      var p = fig.pts[i];
      var e = ease(clamp((elapsed - delay[i]) / MOVE, 0, 1));
      dot.x = dot.sx + (p.x - dot.sx) * e;
      dot.y = dot.sy + (p.y - dot.sy) * e;
      dot.r = dot.sr + (p.r - dot.sr) * e;
      dot.w = dot.sw + (p.w - dot.sw) * e;

      // A spare dot keeps its last colour while it shrinks away, and takes its new
      // one as it grows back, so nothing flashes grey in between.
      if (p.r > 0) {
        var tc = targetColor(i, fig, elapsed);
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
    if (fig.over) fig.over(shown);
    if (leaving && figs[previous].over) figs[previous].over(leaving);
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

    ctx.lineWidth = 1.5;
    ctx.strokeStyle = rgb(theme.text);
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, ring, 0, Math.PI * 2);
    ctx.stroke();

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
    playing = !playing;
    // Resuming: give the current figure a moment before moving on.
    if (playing) startedAt = now - (MOVE + STAGGER + HOLD - 900);
    updateChrome();
    forceDraw = true;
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
