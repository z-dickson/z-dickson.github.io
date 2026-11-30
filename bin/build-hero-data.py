#!/usr/bin/env python3
"""Build _data/hero_figure.json, the real data behind the animated homepage figure.

Sections, each drawn from that work's own data (the figures are described in the
docstrings below and in CLAUDE.md):

  press       PARTYPRESS working paper: totals and topic shares. Local project folder.
  wedge       CPS 2024: each party's net support for climate policy. Local folder.
  energy      PARTYPRESS Figure 2(b): what else energy releases talk about. Local.
  closures    APSR 2026: GP practices that closed 2013-2023, with the year. Local.
  liberate    APSR 2024: Google Trends for "liberate" by state, and the article's
              published mobility estimates (final replication upload). Local.
  covid       Political Communication 2024: each member's opposition share in two
              periods. github.com/z-dickson/PolComm_2024_replication
  pop         Perspectives on Politics 2024: YouGov issue priorities by gender
              (us_MIP.xlsx, uk_MIP.xlsx from the replication repository). Local clone.
  efficiency  Energy bills working paper: mean EPC rating by LSOA, pooled into grid
              squares. Local folder (only the efficiency file and postcode directory).

Nothing is modelled or re-estimated: the script counts rows, takes simple averages
the papers themselves report, copies coordinates, and computes the facts the
captions quote. Several sections read
project folders on the author's machine (paths below). If a folder is missing, that
section is kept as it is in the existing JSON, so the script still runs elsewhere.

    python3 bin/build-hero-data.py && npx prettier --write _data/hero_figure.json

Needs pandas, pyarrow, shapely and openpyxl for the local sections. Every section
but covid reads a local folder; covid comes from the public GitHub repository.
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
# The final replication upload: its output_data holds the estimates behind the published figures.
ELITE_CUES_FINAL = ELITE_CUES_DIR / "elite_cues_APSR_final_upload"
# Local clone of github.com/z-dickson/gender_gap_in_responsiveness_replication (the YouGov files).
POP_DIR = HOME / "Dropbox/main/dickson_main/Research Projects/gender_representation_POP/gender_gap_replication/gender_gap_in_responsiveness_replication"
# Energy prices paper: only the LSOA energy-efficiency file (built from the public EPC
# register) and the ONS postcode directory are read from this folder.
ENERGY_PRICES_DIR = HOME / "Dropbox/main/dickson_main/Research Projects/energy_prices_replication/data"
OUT = pathlib.Path(__file__).resolve().parent.parent / "_data" / "hero_figure.json"

CLOSURE_YEARS = (2013, 2023)
MIN_PARTY_RELEASES = 20  # parties with fewer environment/energy releases are left out of the climate figure
MIN_MEMBER_TWEETS = 5  # members need this many COVID tweets in each period to appear in the COVID figure
EFFICIENCY_CELL_KM = 10  # grid square for the energy-efficiency map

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
    """The CPS article's measure, party by party.

    Press releases on the environment and energy (minus the two nuclear topics), each
    coded +1 if it supports climate policy, -1 if it opposes it, 0 otherwise, exactly
    as plot_party_positions() in the article's functions.py. The article plots the mean
    by party family and half-year; this takes the mean for each party over the whole
    period instead, so that each dot is a party. Parties with fewer than
    MIN_PARTY_RELEASES releases are left out. A few parties appear in the data under
    two English names (a name change, or a different label in different years); they
    are merged under one.
    """
    import pandas as pd

    names = {
        "Radical Right-wing": "Radical right",
        "Christian Democracy": "Christian democrats",
        "Conservative": "Conservatives",
        "Green": "Greens",
        "Liberal": "Liberals",
        "Social Democracy": "Social democrats",
    }
    same_party = {
        ("Austria", "The Greens -- The Green Alternative"): "The Greens",
        ("Germany", "Christian Democratic Union"): "CDU/CSU",
        ("Germany", "Christian Democratic Union / Christian Social Union"): "CDU/CSU",
        ("UK", "Labour Party"): "Labour",
        ("UK", "Liberals"): "Liberal Democrats",
    }
    df = pd.read_pickle(WEDGE_DIR / "data/press_releases.pkl")
    df["climate_position"] = df["climate_position"].fillna(0).astype(float)
    df = df[df["environment_energy"] == 1]
    df = df[~df["topic_model_topics"].isin(["11_nuclear_expansion_power_plant", "1_nuclear_use_energy_environment"])]
    df = df[df["family_name"].isin(names)]
    df = df.assign(name=[same_party.get((c, n), n) for c, n in zip(df["country"], df["party_name_english"])])

    grouped = df.groupby(["family_name", "country", "name"]).agg(n=("climate_position", "size"), position=("climate_position", "mean")).reset_index()
    shown = grouped[grouped["n"] >= MIN_PARTY_RELEASES]
    families = list(names)
    parties = sorted(
        ([r.name, r.country, families.index(r.family_name), round(100 * r.position, 1), int(r.n)] for r in shown.itertuples()),
        key=lambda p: (p[2], p[3]),
    )
    # The claim the caption makes: every party below zero is on the radical right.
    assert all(p[2] == 0 for p in parties if p[3] < 0), "a party outside the radical right is below zero"
    radical = [p for p in parties if p[2] == 0]
    family_means = df.groupby("family_name")["climate_position"].mean()
    years = df["date"].dt.year
    return {
        "families": [names[f] for f in families],  # radical right first
        # release-weighted net support of each family over the whole period, in %
        "family_means": [round(100 * float(family_means[f]), 1) for f in families],
        # name, country, family index, net support (%), press releases
        "parties": parties,
        "min_releases": MIN_PARTY_RELEASES,
        "years": [int(years.min()), int(years.max())],
        "releases": int(shown["n"].sum()),
        "countries": int(shown["country"].nunique()),
        "facts": {
            "radical_parties": len(radical),
            "radical_below_zero": sum(1 for p in radical if p[3] < 0),
            "others_min": min(p[3] for p in parties if p[2] != 0),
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
        # [km east, km north, year closed] for each practice
        "points": sorted(km(e, n) + [int(y)] for e, n, y in zip(located["oseast1m"], located["osnrth1m"], located["year"])),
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

    # The article's dynamic matrix-completion estimates for Republican-majority counties
    # (written by code/matrix_completion.R, plotted as dynamic_MC_estimates_mobility.png).
    # The figure labels period 0 as 16 April, so period t is 16 April + t days.
    import datetime

    def estimates(name):
        rows = list(csv.DictReader((ELITE_CUES_FINAL / f"output_data/table1_dynamic_estimates_{name}.csv").open(encoding="utf-8")))
        out = []
        for row in rows:
            day = datetime.date(2020, 4, 16) + datetime.timedelta(days=int(row[""]))
            out.append([day.isoformat(), round(float(row["ATT"]), 2), round(float(row["CI.lower"]), 2), round(float(row["CI.upper"]), 2)])
        return out

    movement, stay = estimates("move"), estimates("stay")
    assert [r[0] for r in movement] == [r[0] for r in stay]
    return {
        "date": "2020-04-17",
        "term": "liberate",
        "named": ["MN", "MI", "VA"],  # the states in the three "LIBERATE" tweets
        # abbreviation, name, Google Trends interest (0-100, relative to the top state)
        "states": sorted(states),
        # day, estimate, lower and upper 95% bound: movement, and staying at home
        "mobility": {"movement": movement, "stay": stay, "first_treated": "2020-04-17"},
        "source": {
            "label": "“Elite Cues and Non-compliance”, American Political Science Review (2024)",
            "url": "https://doi.org/10.1017/S0003055424000741",
        },
    }


def covid():
    """The article's measure, member by member, in two periods.

    From the replication data (analysis_data.csv): each row is a legislator (an
    anonymous entity_id) and fortnight, with their tweets about COVID-19 and how many
    of those opposed COVID-19 policies. For each member and period, opposition is the
    share of their COVID tweets in that period that opposed the policies (counts pooled
    over the period's fortnights). Members appear if they sent at least
    MIN_MEMBER_TWEETS COVID tweets in both periods. The two independents count as
    Democrats, as in the article, because they caucus with them.
    """
    import statistics
    from collections import defaultdict

    periods = [("2020-04-01", "2020-10-01"), ("2022-01-01", "2023-01-01")]
    tweets = defaultdict(lambda: [[0.0, 0.0], [0.0, 0.0]])  # entity -> per period [opposed, total]
    party_of = {}
    last = ""
    for row in read_csv(POLCOMM + "/analysis_data.csv"):
        last = max(last, row["date"])
        for k, (start, end) in enumerate(periods):
            if start <= row["date"] < end:
                cell = tweets[row["entity_id"]][k]
                cell[0] += float(row["opposition_tweet_count"])
                cell[1] += float(row["total_tweets"])
                party_of[row["entity_id"]] = "Democrat" if row["party"] == "Independent" else row["party"]
    members = []
    for entity, cells in tweets.items():
        if all(c[1] >= MIN_MEMBER_TWEETS for c in cells):
            party = 1 if party_of[entity] == "Republican" else 2
            members.append([party] + [round(100 * c[0] / c[1], 1) for c in cells] + [int(c[1]) for c in cells])
    members.sort()

    def median(party, k):
        return round(statistics.median(m[1 + k] for m in members if m[0] == party))

    return {
        "periods": [[periods[0][0], "2020-09-30"], [periods[1][0], last]],
        # party (1 Republican, 2 Democrat), % opposing in period 1, in period 2, COVID tweets in each
        "members": members,
        "min_tweets": MIN_MEMBER_TWEETS,
        "facts": {
            "republicans": sum(1 for m in members if m[0] == 1),
            "democrats": sum(1 for m in members if m[0] == 2),
            "republican_median": [median(1, 0), median(1, 1)],
            "democrat_median": [median(2, 0), median(2, 1)],
        },
        "source": {
            "label": "“The Effects of COVID-19 Infection on Opposition to COVID-19 Policies”, Political Communication (2024)",
            "url": "https://www.tandfonline.com/doi/full/10.1080/10584609.2024.2364072",
        },
    }


def pop():
    """Voters' issue priorities by gender, as the Perspectives on Politics article measures them.

    The YouGov trackers in the replication repository (us_MIP.xlsx, uk_MIP.xlsx; the
    Male and Female sheets), with issues combined exactly as mip_data() in the
    replication's functions.py, over the window its figures use (late December 2017
    to early January 2022). Each value is the share of respondents naming the issue,
    averaged over the surveys in a calendar month. Americans choose one issue; Britons
    may choose up to three, so the two countries' numbers are not on the same scale.
    """
    import pandas as pd

    issues = ["health", "education", "environment", "crime", "defense", "immigration", "economy", "tax"]

    def sheet(country, gender):
        x = pd.read_excel(POP_DIR / f"data/{country}_MIP.xlsx", sheet_name=gender).transpose()
        x.columns = x.iloc[0]
        x = x.iloc[1:]
        x.columns = x.columns.to_list()
        x.columns = x.columns.str.replace(" ", "_").str.lower().str.replace("'", "").str.replace("/", "_").str.replace("&_", "")
        x = x.apply(pd.to_numeric, errors="coerce")
        if country == "us":
            x["defense"] = x["terrorism"] + x["the_war_in_afghanistan"] + x.national_security_and_foreign_policy
            x["crime"] = x.gun_control + x.crime_and_criminal_justice_reform
            x["health"] = x.medicare + x["health_care"]
            x["economy"] = x.jobs_and_the_economy + x.inflation_prices + x.inflation
            x["environment"] = x.climate_change_and_the_environment
            x["tax"] = x.taxes_and_government_spending
        else:
            x["immigration"] = x.immigration_asylum
            x["economy"] = x.the_economy
            x["environment"] = x.the_environment
            x["defense"] = x.defence_and_security + x.defence_and_terrorism + x.afghanistan
        x.index = pd.to_datetime(pd.Index(x.index.astype(str)).str.replace(".", "", regex=False).str.slice(0, 10))
        x = x[(x.index >= "2017-12-25") & (x.index < "2022-01-10")]
        return x[issues]

    out = {}
    for country in ("us", "uk"):
        women, men = sheet(country, "Female"), sheet(country, "Male")
        months = sorted(set(women.index.to_period("M")) & set(men.index.to_period("M")))
        rows = []
        for month in months:
            w = women[women.index.to_period("M") == month].mean()
            m = men[men.index.to_period("M") == month].mean()
            rows.append([str(month)] + [[round(100 * float(w[i]), 1), round(100 * float(m[i]), 1)] for i in issues])
        mean_w = women.mean()
        mean_m = men.mean()
        out[country] = {
            "surveys": int(len(women)),
            "months": rows,  # month, then [women %, men %] for each issue
            "means": [[round(100 * float(mean_w[i]), 1), round(100 * float(mean_m[i]), 1)] for i in issues],
        }
    return {
        "issues": [i.capitalize() if i != "defense" else "Defence" for i in issues],
        "us": out["us"],
        "uk": out["uk"],
        "source": {
            "label": "“The Gender Gap in Elite-Voter Responsiveness Online”, Perspectives on Politics (2024)",
            "url": "https://doi.org/10.1017/S153759272400104X",
        },
    }


def efficiency():
    """The energy-efficiency map of "Energy Bills and Manufactured Climate Backlash".

    The paper maps the mean energy rating (A = 1 ... G = 7) of each LSOA in England and
    Wales, from energy performance certificates lodged before 2021 (the latest per
    building; energy_efficiency_lsoa21.parquet, built by code/script03). Here each LSOA
    is placed at the mean position of its postcodes (ONS postcode directory) and the
    LSOAs are pooled into EFFICIENCY_CELL_KM grid squares, weighting each by its number
    of certificates.
    """
    import pandas as pd

    lsoa = pd.read_parquet(ENERGY_PRICES_DIR / "energy_efficiency_lsoa21.parquet", columns=["lsoa21", "energy_rating_mean", "epc_count"])
    pc = pd.read_csv(ENERGY_PRICES_DIR / "ONSPD_MAY_2025_UK.csv", usecols=["lsoa21", "oseast1m", "osnrth1m"], dtype={"lsoa21": str})
    pc = pc.dropna()
    pc = pc[pc["lsoa21"].str.match(r"^[EW]01")]
    pc["oseast1m"] = pd.to_numeric(pc["oseast1m"], errors="coerce")
    pc["osnrth1m"] = pd.to_numeric(pc["osnrth1m"], errors="coerce")
    where = pc.dropna().groupby("lsoa21")[["oseast1m", "osnrth1m"]].mean()
    d = lsoa.merge(where, left_on="lsoa21", right_index=True, how="inner")
    size = EFFICIENCY_CELL_KM * 1000
    d = d.assign(cx=(d["oseast1m"] // size).astype(int), cy=(d["osnrth1m"] // size).astype(int), w=d["energy_rating_mean"] * d["epc_count"])
    cells = d.groupby(["cx", "cy"]).agg(w=("w", "sum"), n=("epc_count", "sum"), lsoas=("lsoa21", "size")).reset_index()
    cells = cells[cells["n"] > 0]
    x0, y0 = int(cells["cx"].min()), int(cells["cy"].min())
    return {
        "cell_km": EFFICIENCY_CELL_KM,
        # grid column, grid row (from the south-west), mean rating (1 = A ... 7 = G), certificates
        "cells": [[int(r.cx - x0), int(r.cy - y0), round(r.w / r.n, 2), int(r.n)] for r in cells.itertuples()],
        "lsoas": int(len(d)),
        "certificates": int(d["epc_count"].sum()),
        "source": {
            "label": "“Energy Bills and Manufactured Climate Backlash”, working paper (2025)",
            "url": "https://osf.io/preprints/socarxiv/pn37c_v1",
        },
    }


def main():
    previous = json.loads(OUT.read_text(encoding="utf-8")) if OUT.exists() else {}
    data = {}
    for name, build in (("press", press), ("wedge", wedge), ("energy", energy), ("closures", closures), ("liberate", liberate), ("covid", covid), ("pop", pop), ("efficiency", efficiency)):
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
    print(f"wedge: {len(w['parties'])} parties, {w['releases']:,} releases, {w['countries']} countries, {w['years']}, facts {w['facts']}")
    e = data["energy"]
    print(f"energy: {e['releases']:,} energy releases over {len(e['quarters'])} quarters, facts {e['facts']}")
    g = data["closures"]
    print(f"closures: {g['count']} practices {g['years']}, outline rings {[len(r) for r in g['outline']]}, by year {g['by_year']}")
    s = data["liberate"]
    print(f"liberate: total interest {sum(x[2] for x in s['states'])}, top {sorted(s['states'], key=lambda x: -x[2])[:4]}")
    v = data["covid"]
    print(f"covid: {len(v['members'])} members, periods {v['periods']}, facts {v['facts']}")
    m = data["liberate"]["mobility"]
    print(f"mobility: {len(m['movement'])} days, peak movement {max(r[1] for r in m['movement'])}")
    q = data["pop"]
    print(f"pop: US {q['us']['surveys']} surveys / {len(q['us']['months'])} months, UK {q['uk']['surveys']} / {len(q['uk']['months'])}; US means {q['us']['means']}")
    f = data["efficiency"]
    print(f"efficiency: {len(f['cells'])} cells, {f['lsoas']:,} LSOAs, {f['certificates']:,} certificates")
    print("wrote", OUT, f"({OUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
