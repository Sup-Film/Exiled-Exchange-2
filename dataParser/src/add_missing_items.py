"""Add items that exist in the game but are missing from items.ndjson.

    python add_missing_items.py <tables directory>

The tables directory holds one folder per game language with the exported
tables as <Table>.json. Records that already exist are left alone, so the
script can be run again. Afterwards rebuild the index files by running
`node src/assets/make-index-files.mjs` in renderer.
"""

import argparse
import json
import re
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[2] / "renderer" / "public" / "data"

LANGUAGES = {
    "en": "English",
    "ru": "Russian",
    "cmn-Hant": "Traditional Chinese",
    "ko": "Korean",
    "ja": "Japanese",
    "de": "German",
    "es": "Spanish",
    "pt": "Portuguese",
    "fr": "French",
    "th": "Thai",
}

# The tables also hold leftovers of the first game, so what exists is listed here.
# A currency or augment is listed when https://poe2db.tw/us/Stackable_Currency or
# https://poe2db.tw/us/Augment has it. The value is the NoteCode on its poe2db
# page, None when the page shows none.
ITEMS = {
    "Bat Idol": None,
    "Bloodbound Essence": None,
    "Essence of the Sanguar": None,
    "Gold": None,
    "Greater Tempered Rune": None,
    "Lesser Charging Rune": "lesser-charging-rune",
    "Lesser Tempered Rune": None,
    "Mark of Silas": None,
    "Starlit Ore": "starlit-ore",
    "Tempered Rune": None,
    "Thaumaturgic Flux (Level 5)": None,
    "Thaumaturgic Flux (Level 6)": None,
    "Thaumaturgic Flux (Level 7)": None,
    # bases that the uniques below need
    "Primordial Blade": None,
    "Runeforged Sturdy Crossbow": None,
    "Torture Wand": None,
}

# Base types from https://poe2db.tw/us/Unique_item, runeforged ones from
# https://poe2db.tw/us/Runeforging. poe2db shows no base for Graveturn Bell,
# Requiem and Silver Wolves Heirloom: the first two are taken from raiddex.com
# and mobalytics.gg, the last one from mobalytics.gg only.
UNIQUES = {
    "Anoint in Blood": ["Irradiated Tablet"],
    "Echo of Kalandra": ["Primordial Blade"],
    "Eshtera's Path": ["Ring"],
    "Gatecrasher": ["Sturdy Crossbow", "Runeforged Sturdy Crossbow"],
    "Goldshaper": ["Construct Hammer"],
    "Graveturn Bell": ["Torture Wand"],
    "Horns of Brynden": ["Rusted Greathelm", "Runemastered Rusted Greathelm"],
    "Molten Tenet": ["Plate Belt"],
    "Pledge of Absolution": ["Burnished Gauntlets", "Runemastered Burnished Gauntlets"],
    "Requiem": ["Dark Blade"],
    "Reverie": ["Shaman Mantle", "Runemastered Shaman Mantle"],
    "Safrin's Resolve": ["Ring"],
    "Silver Wolves Heirloom": ["Shortsword"],
    "The Biting Gale": ["Full Plate", "Runemastered Full Plate"],
    "Vow of Naoma": ["Wayfarer Jacket", "Runemastered Wayfarer Jacket"],
    "Zaida's Longevity": ["Ring"],
    "Zalatl's Ire": ["Condemned Talisman"],
}

# item classes an augment stat category applies to, as in the existing records
AUGMENT_CATEGORIES = {
    "Martial Weapon": [
        "Bow",
        "Claw",
        "Crossbow",
        "Dagger",
        "Flail",
        "One Hand Axe",
        "One Hand Mace",
        "One Hand Sword",
        "Spear",
        "Talisman",
        "Two Hand Axe",
        "Two Hand Mace",
        "Two Hand Sword",
        "Warstaff",
    ],
    "Wand or Staff": ["Wand", "Staff"],
    "Armour": [
        "Helmet",
        "Body Armour",
        "Boots",
        "Gloves",
        "Buckler",
        "Focus",
        "Shield",
    ],
}

# existing records the augment derivation has to reproduce before it is trusted
AUGMENT_CONTROLS = ["Greater Iron Rune", "Desert Rune", "Greater Charging Rune"]

UNIQUE_WORDLIST = 6


class Tables:
    def __init__(self, root: Path, language: str) -> None:
        self.dir = root / language

    def get(self, name: str) -> list[dict]:
        with open(self.dir / f"{name}.json", encoding="utf-8") as file:
            return json.load(file)


class English:
    """Lookups that are the same for every language."""

    def __init__(self, root: Path) -> None:
        tables = Tables(root, "English")
        self.bases = {}
        for row in tables.get("BaseItemTypes"):
            self.bases.setdefault(row["Name"], row)
        self.classes = [row["Id"] for row in tables.get("ItemClasses")]
        self.tags = [row["Id"] for row in tables.get("Tags")]
        self.stats = [row["Id"] for row in tables.get("Stats")]
        self.words = tables.get("Words")
        self.unique_words = {
            row["Text2"]: index
            for index, row in enumerate(self.words)
            if row["Wordlist"] == UNIQUE_WORDLIST
        }
        categories = [row["Id"] for row in tables.get("SoulCoreStatCategories")]
        cores = {
            row["BaseItemType"]: index
            for index, row in enumerate(tables.get("SoulCores"))
        }
        core_stats = tables.get("SoulCoreStats")
        self.augments = {
            name: [
                (
                    categories[line["StatCategory"]],
                    [self.stats[stat] for stat in line["Stats"]],
                    line["StatsValues"],
                )
                for line in core_stats
                if line["SoulCore"] == cores[row["_index"]]
            ]
            for name, row in self.bases.items()
            if row["_index"] in cores
        }


def stats_by_id(language: str) -> dict[str, dict]:
    stats = {}
    with open(DATA_DIR / language / "stats.ndjson", encoding="utf-8") as file:
        for line in file:
            record = json.loads(line)
            for stat in record.get("stats", [record]):
                if "id" in stat:
                    stats.setdefault(stat["id"], stat)
    return stats


def augment_lines(english: English, stats: dict[str, dict], name: str) -> list[dict]:
    lines = []
    for category, stat_ids, values in english.augments[name]:
        stat = next((stats[i] for i in stat_ids if i in stats), None)
        if stat is None:
            print(f"{name}: no stat or trade id for {', '.join(stat_ids)}, left out")
            continue
        matchers = sorted(stat["matchers"], key=lambda m: len(m["string"]))
        matcher = next(
            (m for m in matchers if not m.get("negate") and not m.get("value")),
            matchers[0],
        )
        lines.append(
            {
                "categories": AUGMENT_CATEGORIES[category],
                "string": matcher["string"],
                "values": values,
                "tradeId": stat["trade"]["ids"].get("rune"),
                "socketBound": False,
            }
        )
    return lines


def check_name(name: str) -> str:
    # a name with size markup needs a tradeName, none of the listed items has one
    if not name or re.search(r"[<>{}\[\]|]", name):
        raise ValueError(f"unexpected item name: {name!r}")
    return name


def item_record(
    english: English,
    local_bases: dict[str, str],
    stats: dict[str, dict],
    ref_name: str,
    trade_tag: str | None,
) -> dict:
    row = english.bases[ref_name]
    item_class = english.classes[row["ItemClass"]]
    record = {
        "name": check_name(local_bases[row["Id"]]),
        "refName": ref_name,
        "namespace": "ITEM",
        "icon": "%NOT_FOUND%",
        "tags": [english.tags[tag] for tag in row["Tags"]],
    }
    if trade_tag:
        record["tradeTag"] = trade_tag
    record["craftable"] = {
        "category": "Currency" if item_class == "StackableCurrency" else item_class
    }
    record["w"] = row["Width"]
    record["h"] = row["Height"]
    if item_class == "SoulCore":
        lines = augment_lines(english, stats, ref_name)
        if lines:
            record["augment"] = lines
    return record


def unique_record(
    english: English,
    local_words: list[dict],
    base: dict,
    ref_name: str,
) -> dict:
    index = english.unique_words[ref_name]
    if local_words[index]["Text"] != english.words[index]["Text"]:
        raise ValueError(f"Words rows differ between languages at {index}")
    return {
        "name": check_name(local_words[index]["Text2"]),
        "refName": ref_name,
        "namespace": "UNIQUE",
        "unique": {"base": base["refName"]},
        "icon": "%NOT_FOUND%",
        "tags": base["tags"],
        "w": base["w"],
        "h": base["h"],
    }


def key_of(record: dict) -> tuple[str, str | None, str | None]:
    return (
        record["namespace"],
        record.get("refName"),
        record.get("unique", {}).get("base"),
    )


def insert(lines: list[str], records: list[dict], new: dict, newline: str) -> None:
    """Keep each namespace sorted by refName and equal refNames together."""
    position = None
    last = None
    for index, record in enumerate(records):
        # a few upstream records have no name, they stay at the end
        if record["namespace"] != new["namespace"] or "refName" not in record:
            continue
        if record["refName"] > new["refName"]:
            position = index
            break
        last = index
    if position is None:
        position = last + 1
    lines.insert(position, json.dumps(new, ensure_ascii=False) + newline)
    records.insert(position, new)


def add_to_language(english: English, root: Path, language: str) -> int:
    tables = Tables(root, LANGUAGES[language])
    local_bases = {row["Id"]: row["Name"] for row in tables.get("BaseItemTypes")}
    local_words = tables.get("Words")
    stats = stats_by_id(language)

    path = DATA_DIR / language / "items.ndjson"
    with open(path, encoding="utf-8", newline="") as file:
        lines = file.readlines()
    newline = "\r\n" if lines[0].endswith("\r\n") else "\n"
    records = [json.loads(line) for line in lines]
    known = {key_of(record) for record in records}

    for record in records:
        if record.get("refName") in AUGMENT_CONTROLS:
            derived = augment_lines(english, stats, record["refName"])
            if derived != record["augment"]:
                raise ValueError(
                    f"{language}: cannot reproduce augment of {record['refName']}"
                )

    added = 0
    for ref_name, trade_tag in ITEMS.items():
        if ("ITEM", ref_name, None) not in known:
            new = item_record(english, local_bases, stats, ref_name, trade_tag)
            insert(lines, records, new, newline)
            added += 1

    item_bases = {
        record["refName"]: record
        for record in records
        if record["namespace"] == "ITEM" and "refName" in record
    }
    for ref_name, bases in UNIQUES.items():
        for base in bases:
            if ("UNIQUE", ref_name, base) in known:
                continue
            if base not in english.bases or base not in item_bases:
                raise ValueError(f"unknown base type of {ref_name}: {base}")
            new = unique_record(english, local_words, item_bases[base], ref_name)
            insert(lines, records, new, newline)
            added += 1

    if added:
        with open(path, "w", encoding="utf-8", newline="") as file:
            file.write("".join(lines))
    return added


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("tables", type=Path, help="directory with the game tables")
    root = parser.parse_args().tables

    english = English(root)
    for language in LANGUAGES:
        print(f"{language}: added {add_to_language(english, root, language)}")


if __name__ == "__main__":
    main()
