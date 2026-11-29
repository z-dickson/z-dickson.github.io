#!/usr/bin/env python3
"""Build _data/hero_figure.json, the real data behind the animated homepage figure.

One figure per piece of work, each drawn from that work's own data:

  press     PARTYPRESS working paper (Dickson & Erfort). Totals from the public
            dashboard metadata; the share of sentences on each policy topic from the
            released document-level file. Local project folder.
  wedge     "Going against the Grain: Climate Change as a Wedge Issue for the
            Radical Right" (Comparative Political Studies 2024). The article's
            Figure 2: party families' positions on climate policy in their press
            releases, by half-year. Local replication folder (the same
            press_releases.pkl is in github.com/z-dickson/CPS_2024_replication).
  energy    PARTYPRESS again: the article's Figure 2(b), what else press releases
            about energy also talk about (climate or the economy), by quarter.
            Local project folder.
  closures  "Public Service Decline and Support for the Populist Right" (APSR 2026).
            GP practices that closed 2013-2023, located by postcode, exactly as
            create_gp_patient_survey_panel/get_practice_closures.py does, keeping
            those with an English postcode. The outline of England is traced from
            the same postcode directory. Local folder.
  liberate  "Elite Cues and Non-compliance" (APSR 2024). Google Trends interest in
            "liberate" by state on 17 April 2020. Local replication folder.
  covid     "The Effects of COVID-19 Infection on Opposition to COVID-19 Policies"
            (Political Communication 2024). The article's Figure 2: the share of
            legislators' COVID tweets opposing COVID policies, by party and
            fortnight, computed as the replication code does.
            github.com/z-dickson/PolComm_2024_replication

Nothing is modelled or re-estimated: the script counts rows, takes simple averages
the papers themselves report, copies coordinates, and computes the facts the
captions quote. Several sections read
project folders on the author's machine (paths below). If a folder is missing, that
section is kept as it is in the existing JSON, so the script still runs elsewhere.

    python3 bin/build-hero-data.py && npx prettier --write _data/hero_figure.json

Needs pandas, pyarrow and shapely for the local sections.
Five sections (press, wedge, energy, closures, liberate) read local folders; covid
comes from the public GitHub repository.
"""

import csv
import io
import json
import pathlib
import sys
import urllib.request

RAW = "https://raw.githubusercontent.com/z-dickson"
POLCOMM = RAW + "/PolComm_2024_replication/HEAD"
HOME = pathlib.Path.home()
PARTYPRESS_DIR = HOME / "Dropbox/main/dickson_main/Research Projects/party press v2 article"
NHS_DIR = HOME / "Dropbox/main/dickson_main/Research Projects/NHS_APSR_DATAVERSE_REPO"
ELITE_CUES_DIR = HOME / "Dropbox/main/Joint_projects_zach_sara/elite_cues_apsr_submission/apsr_replication"
WEDGE_DIR = HOME / "Dropbox/main/Joint_projects_zach_sara/Wedge_Issue_paper/CPS resubmission/Replication/climate_change_radical_right_CPS"
OUT = pathlib.Path(__file__).resolve().parent.parent / "_data" / "hero_figure.json"

CLOSURE_YEARS = (2013, 2023)

TOPIC_LABELS = {"Law and Crime": "Law and crime", "International Affairs": "International affairs", "Social Welfare": "Social welfare"}
CAP_CODES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23]
STATES = {
    "Alabama": "AL", "Alaska": "AK", "Arizona": "AZ", "Arkansas": "AR", "California": "CA", "Colorado": "CO",
    "Connecticut": "CT", "Delaware": "DE", "District of Columbia": "DC", "Florida": "FL", "Georgia": "GA",
    "Hawaii": "HI", "Idaho": "ID", "Illinois": "IL", "Indiana": "IN", "Iowa": "IA", "Kansas": "KS",
    "Kentucky": "KY", "Louisiana": "LA", "Maine": "ME", "Maryland": "MD", "Massachusetts": "MA",
    "Michigan": "MI", "Minnesota": "MN", "Mississippi": "MS", "Missouri": "MO", "Montana": "MT",
    "Nebraska": "NE", "Nevada": "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM",
    "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", "Ohio": "OH", "Oklahoma": "OK",
    "Oregon": "OR", "Pennsylvania": "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD",
    "Tennessee": "TN", "Texas": "TX", "Utah": "UT", "Vermont": "VT", "Virginia": "VA", "Washington": "WA",
    "West Virginia": "WV", "Wisconsin": "WI", "Wyoming": "WY",
}  # fmt: skip


def read_csv(url):
    with urllib.request.urlopen(url, timeout=60) as response:
        return list(csv.DictReader(io.StringIO(response.read().decode("utf-8"))))


def press():
    import pyarrow.parquet as pq

    meta = json.loads((PARTYPRESS_DIR / "partypress_website/dashboard/data/meta.json").read_text())
    labels = {t["code"]: TOPIC_LABELS.get(t["label"], t["label"]) for t in meta["topics"]}
    columns = ["n_sentences"] + [f"hard_share_{c}" for c in CAP_CODES]
    docs = pq.read_table(PARTYPRESS_DIR / "data/v1fix/aggregated/documents.parquet", columns=columns).to_pandas()
    assert len(docs) == meta["totals"]["documents"], "document file and dashboard metadata disagree"
    sentences = {c: float((docs[f"hard_share_{c}"].fillna(0) * docs["n_sentences"]).sum()) for c in CAP_CODES}
    total = sum(sentences.values())
    topics = sorted(
        ({"name": labels[c], "share": round(100 * sentences[c] / total, 1)} for c in CAP_CODES if c),
        key=lambda t: -t["share"],
    )
    return {
        "documents": meta["totals"]["documents"],
        "sentences": meta["totals"]["sentences"],
        "countries": meta["totals"]["countries"],
        "parties": meta["totals"]["parties"],
        "topics": topics,  # % of all sentences, most common first
        "non_policy": round(100 * sentences[0] / total, 1),
        "source": {
            "label": "“PARTYPRESS: A Sentence-Level Database of Party Issue Attention”, working paper (2026)",
            "url": "/assets/pdf/partypress_sentence_level.pdf",
        },
    }


def wedge():
    """Figure 2 of the CPS article, following plot_party_positions() in its functions.py.

    Press releases on the environment and energy (minus the two nuclear topics), each
    coded +1 if it supports climate policy, -1 if it opposes it, 0 otherwise. The figure
    is the mean of that code by party family and half-year. (The article then applies a
    LOWESS smoother with frac=0.14, which at 27 half-years leaves the means unchanged.)
    """
    import warnings

    import pandas as pd

    names = {
        "Radical Right-wing": "Radical right",
        "Christian Democracy": "Christian democrats",
        "Conservative": "Conservatives",
        "Green": "Greens",
        "Liberal": "Liberals",
        "Social Democracy": "Social democrats",
    }
    df = pd.read_pickle(WEDGE_DIR / "data/press_releases.pkl")
    df["climate_position"] = df["climate_position"].fillna(0).astype(float)
    df = df[df["environment_energy"] == 1]
    df = df[~df["topic_model_topics"].isin(["11_nuclear_expansion_power_plant", "1_nuclear_use_energy_environment"])]
    df = df[df["family_name"].isin(names)]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", FutureWarning)  # "6M" is the frequency the article uses
        grouped = df.groupby(["family_name", pd.Grouper(key="date", freq="6M")]).agg(n=("total", "sum"), position=("climate_position", "mean"))
    dates = sorted(grouped.index.get_level_values("date").unique())
    families = []
    for family, label in names.items():
        cells = grouped.loc[family]
        families.append(
            {
                "name": label,
                # net support in %, and press releases, for each half-year (None where there were none)
                "values": [round(100 * float(cells.loc[d, "position"]), 1) if d in cells.index else None for d in dates],
                "n": [int(cells.loc[d, "n"]) if d in cells.index else 0 for d in dates],
            }
        )

    radical = families[0]["values"]
    last_non_negative = max(k for k, v in enumerate(radical) if v is not None and v >= 0)
    return {
        "dates": [d.strftime("%Y-%m-%d") for d in dates],  # the day each half-year ends
        "families": families,  # radical right first
        "releases": int(len(df)),
        "parties": int(df["party_name_english"].nunique()),
        "countries": int(df["country"].nunique()),
        "facts": {
            # the radical right's balance has been below zero in every half-year after this one
            "radical_negative_after": dates[last_non_negative].strftime("%Y-%m-%d"),
            "others_always_positive": all(v is None or v > 0 for fam in families[1:] for v in fam["values"]),
        },
        "source": {
            "label": "“Going against the Grain: Climate Change as a Wedge Issue for the Radical Right”, Comparative Political Studies (2024)",
            "url": "https://doi.org/10.1177/00104140241271297",
        },
    }


def energy():
    """Figure 2(b) of the PARTYPRESS article: what else energy press releases talk about.

    Follows substantive_demonstration/energy_climate_story_figures.py in the project
    folder: releases from parties in the six ParlGov families with at least three policy
    sentences; a release "attends to" an issue when its expected share of sentences on
    it is at least 0.10. For each quarter from 2015 to 2025Q3: the number of releases
    attending to energy (CAP topic 8), and how many of those also attend to the
    environment (topic 7, which includes climate) and to macroeconomics (topic 1).
    """
    import pandas as pd
    import pyarrow.parquet as pq

    families = ["Communist/Socialist", "Green/Ecologist", "Social democracy", "Liberal", "Christian democracy", "Conservative", "Right-wing"]
    tau, min_policy = 0.10, 3
    columns = ["date", "family", "n_policy_sentences", "exp_share_8", "exp_share_7", "exp_share_1"]
    d = pq.read_table(PARTYPRESS_DIR / "data/v1fix/aggregated/documents.parquet", columns=columns).to_pandas()
    d = d[d["family"].isin(families) & (d["n_policy_sentences"] >= min_policy)]
    d = d.assign(q=pd.to_datetime(d["date"]).dt.to_period("Q").dt.start_time)
    d = d[(d["q"] >= "2015-01-01") & (d["q"] < "2025-10-01")]
    e = d["exp_share_8"] >= tau
    d = d.assign(e=e, ec=e & (d["exp_share_7"] >= tau), em=e & (d["exp_share_1"] >= tau))
    quarters = d.groupby("q").agg(n=("e", "size"), n_e=("e", "sum"), n_ec=("ec", "sum"), n_em=("em", "sum")).sort_index()

    def pooled(column, start, end):
        window = quarters[(quarters.index >= start) & (quarters.index < end)]
        return round(100 * window[column].sum() / window["n_e"].sum())

    pre, post = ("2019-01-01", "2022-01-01"), ("2022-04-01", "2025-01-01")  # the article's comparison windows
    return {
        # quarter start, releases attending to energy, of which also climate/environment, also the economy
        "quarters": [[q.strftime("%Y-%m-%d"), int(r.n_e), int(r.n_ec), int(r.n_em)] for q, r in quarters.iterrows()],
        "events": [["2021-09-01", "Gas prices surge"], ["2022-02-24", "Russia invades Ukraine"]],
        "releases": int(quarters["n_e"].sum()),
        "facts": {
            "climate_before": pooled("n_ec", *pre),
            "climate_after": pooled("n_ec", *post),
            "economy_before": pooled("n_em", *pre),
            "economy_after": pooled("n_em", *post),
        },
        "source": {
            "label": "“PARTYPRESS: A Sentence-Level Database of Party Issue Attention”, working paper (2026)",
            "url": "/assets/pdf/partypress_sentence_level.pdf",
        },
    }


def closures():
    import pandas as pd
    import shapely

    # epraccur.csv has no header row; the columns that matter are postcode (10th),
    # close date (12th) and prescribing setting (26th; 4 = GP practice).
    register = pd.read_csv(NHS_DIR / "data/epraccur.csv", header=None, dtype=str)
    register = register[register[25] == "4"]
    closed = pd.to_datetime(register[11], format="%Y%m%d", errors="coerce")
    register = register.assign(year=closed.dt.year)[closed.notna()]
    register = register[register["year"].between(*CLOSURE_YEARS)]

    postcodes = pd.read_parquet(NHS_DIR / "data/postcodes_2023.parquet", columns=["pcds", "oseast1m", "osnrth1m", "ctry"])
    located = register.merge(postcodes, left_on=9, right_on="pcds", how="left").dropna(subset=["oseast1m", "osnrth1m"])
    # The register includes a handful of practices with Welsh postcodes; the figure is of England.
    located = located[located["ctry"] == "E92000001"]

    # Outline of England, traced from the same postcode directory: mark every 2.5 km
    # grid square (British National Grid) that contains an English postcode, merge the
    # squares, close the gaps left by empty moorland, and keep the mainland plus any
    # island big enough to see (the Isle of Wight).
    cell = 2500
    england = postcodes[(postcodes["ctry"] == "E92000001") & postcodes["oseast1m"].notna() & (postcodes["osnrth1m"] > 0)]
    squares = set(zip((england["oseast1m"] // cell).astype(int), (england["osnrth1m"] // cell).astype(int)))
    land = shapely.unary_union([shapely.box(x * cell, y * cell, (x + 1) * cell, (y + 1) * cell) for x, y in squares])
    land = land.buffer(7000).buffer(-7000)
    parts = list(land.geoms) if land.geom_type == "MultiPolygon" else [land]
    parts = [shapely.Polygon(p.exterior).simplify(1200) for p in parts if p.area > 150e6]
    parts.sort(key=lambda p: -p.area)

    min_e = min(p.bounds[0] for p in parts)
    min_n = min(p.bounds[1] for p in parts)

    def km(east, north):
        return [round((east - min_e) / 1000, 1), round((north - min_n) / 1000, 1)]

    return {
        "years": list(CLOSURE_YEARS),
        "count": int(len(located)),
        "by_year": {int(y): int(n) for y, n in located["year"].value_counts().sort_index().items()},
        # kilometres east and north of the outline's south-west corner
        "points": sorted(km(e, n) for e, n in zip(located["oseast1m"], located["osnrth1m"])),
        # one ring per land mass, mainland first
        "outline": [[km(e, n) for e, n in part.exterior.coords] for part in parts],
        "source": {
            "label": "“Public Service Decline and Support for the Populist Right”, American Political Science Review (2026)",
            "url": "https://doi.org/10.1017/S0003055426101944",
        },
    }


def liberate():
    path = ELITE_CUES_DIR / "data/google_trends_data/liberate_apr_17_by_state.csv"
    states = []
    for row in csv.reader(path.open(encoding="utf-8-sig")):
        if len(row) == 2 and row[0] in STATES:
            states.append([STATES[row[0]], row[0], int(row[1]) if row[1].strip() else 0])
    assert len(states) == 51, f"expected 51 states, found {len(states)}"
    return {
        "date": "2020-04-17",
        "term": "liberate",
        "named": ["MN", "MI", "VA"],  # the states in the three "LIBERATE" tweets
        # abbreviation, name, Google Trends interest (0-100, relative to the top state)
        "states": sorted(states),
        "source": {
            "label": "“Elite Cues and Non-compliance”, American Political Science Review (2024)",
            "url": "https://doi.org/10.1017/S0003055424000741",
        },
    }


def covid():
    """Figure 2 of the article: opposition to COVID-19 policies by party, over time.

    Follows the replication code (figures.py): for each legislator and fortnight,
    opposition = opposition tweets / tweets about COVID; then the mean and standard
    error by party and date, with the two independents counted as Democrats because
    they caucus with them. Legislator-fortnights with no COVID tweets have no share.
    Party-fortnights with fewer than two such legislators (the first weeks of 2020)
    have no standard error and are left out.
    """
    import statistics
    from collections import defaultdict

    shares = defaultdict(list)
    for row in read_csv(POLCOMM + "/analysis_data.csv"):
        total = float(row["total_tweets"])
        if total > 0:
            party = "Democrat" if row["party"] == "Independent" else row["party"]
            shares[(row["date"], party)].append(float(row["opposition_tweet_count"]) / total)

    def cell(date, party):
        values = shares.get((date, party), [])
        if len(values) < 2:
            return None
        sem = statistics.stdev(values) / len(values) ** 0.5
        return [round(100 * statistics.mean(values), 1), round(100 * sem, 2), len(values)]

    dates = sorted({date for date, _ in shares})
    # date, then [mean %, standard error, legislators] for Republicans and for Democrats
    series = [[date, cell(date, "Republican"), cell(date, "Democrat")] for date in dates]

    def average(party_index, start, end):
        values = [row[party_index][0] for row in series if start <= row[0] < end and row[party_index]]
        return round(statistics.mean(values))

    return {
        "period_days": 14,
        "series": series,
        "facts": {
            # averages of the fortnightly party means, for the caption
            "republican_2020": average(1, "2020-04-01", "2020-10-01"),
            "republican_2022": average(1, "2022-01-01", "2023-01-01"),
            "democrat_all": average(2, "2020-01-01", "2023-01-01"),
        },
        "source": {
            "label": "“The Effects of COVID-19 Infection on Opposition to COVID-19 Policies”, Political Communication (2024)",
            "url": "https://www.tandfonline.com/doi/full/10.1080/10584609.2024.2364072",
        },
    }


def main():
    previous = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    data = {}
    for name, build in (("press", press), ("wedge", wedge), ("energy", energy), ("closures", closures), ("liberate", liberate), ("covid", covid)):
        try:
            data[name] = build()
        except (FileNotFoundError, ImportError, OSError) as err:
            if name not in previous:
                sys.exit(f"{name}: cannot build ({err}) and there is no earlier copy to keep")
            print(f"{name}: source not available here ({err}); keeping the existing section")
            data[name] = previous[name]
    OUT.write_text(json.dumps(data, ensure_ascii=False) + "\n", encoding="utf-8")

    p = data["press"]
    print(f"press: {p['documents']:,} releases, {p['sentences']:,} sentences, top topics {p['topics'][:4]}, non-policy {p['non_policy']}%")
    w = data["wedge"]
    print(f"wedge: {w['releases']:,} releases, {w['parties']} parties, {w['countries']} countries, {len(w['dates'])} half-years, facts {w['facts']}")
    e = data["energy"]
    print(f"energy: {e['releases']:,} energy releases over {len(e['quarters'])} quarters, facts {e['facts']}")
    g = data["closures"]
    print(f"closures: {g['count']} practices {g['years']}, outline rings {[len(r) for r in g['outline']]}, by year {g['by_year']}")
    s = data["liberate"]
    print(f"liberate: total interest {sum(x[2] for x in s['states'])}, top {sorted(s['states'], key=lambda x: -x[2])[:4]}")
    v = data["covid"]
    print(f"covid: {len(v['series'])} fortnights, facts {v['facts']}")
    print("wrote", OUT, f"({OUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
