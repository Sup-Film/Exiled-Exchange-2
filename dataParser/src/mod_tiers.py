"""Builds renderer/public/data/mod-tiers.json: the prefix and suffix ladders of
every gear, flask and charm base. Jewels are left out, their modifiers have one
tier each.

    python dataParser/src/mod_tiers.py <tables dir> [--files <dir>]

<tables dir> holds one directory per language with the exported game tables, only
English is read. --files (default: <tables dir>/../files) holds
stat_descriptions.csd and the abstract .it files of the equipment classes.
"""

import argparse
import json
import re
from collections import defaultdict
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
DATA_DIR = REPO / "renderer" / "public" / "data"

PREFIX, SUFFIX = 1, 2
ITEM_DOMAIN, FLASK_DOMAIN = 1, 2
CLASS_DOMAINS = {
    **dict.fromkeys(
        [
            "Ring", "Amulet", "Belt", "Body Armour", "Helmet", "Gloves", "Boots",
            "Quiver", "TowerShield", "CrestShield", "Targe", "Buckler", "Focus",
            "Wand", "Sceptre", "Staff", "Warstaff", "Bow", "Crossbow", "Spear",
            "Flail", "Claw", "Dagger", "One Hand Axe", "Two Hand Axe",
            "One Hand Mace", "Two Hand Mace", "One Hand Sword", "Two Hand Sword",
            "Talisman",
        ],
        ITEM_DOMAIN,
    ),
    **dict.fromkeys(["LifeFlask", "ManaFlask", "UtilityFlask"], FLASK_DOMAIN),
}

# Parent templates that are not among the exported files.
MISSING_PARENT_TAGS = {
    "Metadata/Items/Armours/AbstractArmour": {"armour"},
    "Metadata/Items/Armours/Shields/AbstractShield": {"shield", "armour"},
    "Metadata/Items/Armours/Shields/AbstractCrestShield": {"shield", "armour"},
    "Metadata/Items/Armours/Shields/AbstractTarge": {"shield", "armour"},
    "Metadata/Items/Weapons/OneHandWeapons/AbstractOneHandWeapon": {"weapon"},
    "Metadata/Items/Weapons/TwoHandWeapons/AbstractTwoHandWeapon": {"weapon"},
}


def rounded(value: Decimal, places: int) -> Decimal:
    return value.quantize(Decimal(1).scaleb(-places), ROUND_HALF_UP)


# Stat description handlers that change the printed number. A line that needs any
# other handler is left out of the data.
HANDLERS = {
    "negate": lambda v: -v,
    "double": lambda v: v * 2,
    "negate_and_double": lambda v: v * -2,
    "times_twenty": lambda v: v * 20,
    "divide_by_two_0dp": lambda v: rounded(v / 2, 0),
    "divide_by_five": lambda v: v / 5,
    "divide_by_ten_0dp": lambda v: rounded(v / 10, 0),
    "divide_by_ten_1dp": lambda v: rounded(v / 10, 1),
    "divide_by_ten_1dp_if_required": lambda v: rounded(v / 10, 1),
    "divide_by_one_hundred": lambda v: v / 100,
    "divide_by_one_hundred_2dp": lambda v: rounded(v / 100, 2),
    "divide_by_one_hundred_2dp_if_required": lambda v: rounded(v / 100, 2),
    "per_minute_to_per_second": lambda v: rounded(v / 60, 1),
    "per_minute_to_per_second_0dp": lambda v: rounded(v / 60, 0),
    "per_minute_to_per_second_1dp": lambda v: rounded(v / 60, 1),
    "per_minute_to_per_second_2dp": lambda v: rounded(v / 60, 2),
    "per_minute_to_per_second_2dp_if_required": lambda v: rounded(v / 60, 2),
    "milliseconds_to_seconds": lambda v: v / 1000,
    "milliseconds_to_seconds_0dp": lambda v: rounded(v / 1000, 0),
    "milliseconds_to_seconds_1dp": lambda v: rounded(v / 1000, 1),
    "milliseconds_to_seconds_2dp": lambda v: rounded(v / 1000, 2),
    "milliseconds_to_seconds_2dp_if_required": lambda v: rounded(v / 1000, 2),
}
# Handlers without a stat index argument.
FLAGS = {"canonical_line"}
# Handlers whose argument does not change the number.
ANNOTATIONS = {"reminderstring", "canonical_stat"}

PLACEHOLDER = re.compile(r"\+?\{(\d*)(?::[^}]*)?\}")
MARKUP = re.compile(r"\[(?:[^\]|]*\|)?([^\]]*)\]")


def read_descriptions(path: Path) -> dict:
    """Maps a stat id to its (stat ids, variants) block, English only."""
    lines = path.read_text(encoding="utf-16").splitlines()
    blocks = {}
    i = 0
    while i < len(lines):
        if not lines[i].startswith("description"):
            i += 1
            continue
        ids = lines[i + 1].split()[1:]
        count = int(lines[i + 2])
        variants = []
        for line in lines[i + 3 : i + 3 + count]:
            match = re.match(r'\s*([^"]*)"((?:[^"\\]|\\.)*)"(.*)', line)
            variants.append((match[1].split(), match[2], match[3].split()))
        block = (tuple(ids), variants)
        for stat_id in ids:
            blocks[stat_id] = block
        i += 3 + count
    return blocks


def read_matchers(path: Path) -> dict:
    """Maps an English stat line with "#" to the stats the app parses it as."""
    matchers = defaultdict(list)
    with path.open(encoding="utf-8") as file:
        for line in file:
            record = json.loads(line)
            for stat in record.get("stats", [record]):
                for matcher in stat["matchers"]:
                    matchers[matcher["string"]].append((stat["ref"], matcher))
    return matchers


def condition_holds(condition: str, value: int) -> bool:
    if condition == "#":
        return True
    if condition.startswith("!"):
        return value != int(condition[1:])
    low, _, high = condition.partition("|")
    if not high:
        return value == int(low)
    return (low == "#" or value >= int(low)) and (high == "#" or value <= int(high))


def find_variant(variants: list, values: list):
    for index, (conditions, _, _) in enumerate(variants):
        if all(map(condition_holds, conditions, values)):
            return index
    return None


def number(value: Decimal):
    return int(value) if value == value.to_integral_value() else float(value)


class Printer:
    def __init__(self, blocks: dict, matchers: dict):
        self.blocks = blocks
        self.matchers = matchers

    def lines(self, stats: list) -> tuple[list, list] | None:
        """Printed lines of a mod, None when unsure.

        The first list is [ref, min, max, ...]. The second has one entry per
        line: None, or one [min, max] per number of a line with several.
        """
        values = {stat_id: bounds for stat_id, bounds in stats}
        done = set()
        lines, numbers = [], []
        for stat_id, _ in stats:
            block = self.blocks.get(stat_id)
            if block is None:
                # hidden stat, the app checks the number of lines
                continue
            ids, variants = block
            if ids in done:
                continue
            done.add(ids)
            bounds = [values.get(other, (0, 0)) for other in ids]
            if all(low == 0 and high == 0 for low, high in bounds):
                continue
            variant = find_variant(variants, [low for low, _ in bounds])
            if variant is None or variant != find_variant(
                variants, [high for _, high in bounds]
            ):
                return None
            line = self.line(variants[variant], bounds)
            if line is None:
                return None
            lines += line[0]
            numbers.append(line[1])
        return (lines, numbers) if lines else None

    def line(self, variant: tuple, bounds: list) -> tuple[list, list | None] | None:
        _, text, tokens = variant
        handlers = defaultdict(list)
        tokens = iter(tokens)
        for name in tokens:
            if name in FLAGS:
                continue
            argument = next(tokens)
            if name in ANNOTATIONS:
                continue
            if name not in HANDLERS:
                return None
            handlers[int(argument) - 1].append(HANDLERS[name])

        text = MARKUP.sub(r"\1", text.replace("\\n", "\n")).replace("%%", "%")
        printed = []
        for position, match in enumerate(PLACEHOLDER.finditer(text)):
            index = int(match[1] or position)
            ends = [Decimal(end) for end in bounds[index]]
            for handler in handlers[index]:
                ends = [handler(end) for end in ends]
            printed.append(sorted(ends))

        template = PLACEHOLDER.sub("#", text)
        found = self.matchers.get(template, [])
        if len({ref for ref, _ in found}) > 1:
            # "... in Map" style stats print the same line as the gear stat
            found = [(ref, matcher) for ref, matcher in found if ref == template]
        if not found:
            return None
        ref, matcher = found[0]
        if not printed:
            if "value" not in matcher:
                return None
            printed = [[Decimal(matcher["value"])] * 2]
        if matcher.get("negate"):
            printed = [[-high, -low] for low, high in printed]
        # the app reads a line with two numbers as their average
        low, high = (sum(ends) / len(printed) for ends in zip(*printed))
        each = None
        if len(printed) > 1:
            each = [[number(end) for end in ends] for ends in printed]
        return [ref, number(low), number(high)], each


class Templates:
    """Tags a base inherits from its .it templates."""

    def __init__(self, files: Path):
        self.files = files
        self.cache = {}

    def tags(self, path: str) -> set:
        if path not in self.cache:
            file = self.files / f"{path.lower().replace('/', '@')}.it"
            if file.exists():
                text = file.read_text(encoding="utf-16")
                tags = set(re.findall(r'\btag\s*=\s*"([^"]+)"', text))
                for parent in re.findall(r'^extends\s+"([^"]+)"', text, re.M):
                    tags |= self.tags(parent)
            else:
                tags = MISSING_PARENT_TAGS.get(path, set())
            self.cache[path] = tags
        return self.cache[path]


def build(tables: Path, files: Path) -> dict:
    def table(name: str) -> list:
        return json.loads((tables / "English" / f"{name}.json").read_text("utf-8"))

    tags = [row["Id"] for row in table("Tags")]
    stats = [row["Id"] for row in table("Stats")]
    classes = [row["Id"] for row in table("ItemClasses")]
    printer = Printer(
        read_descriptions(files / "data@StatDescriptions@stat_descriptions.csd"),
        read_matchers(DATA_DIR / "en" / "stats.ndjson"),
    )
    templates = Templates(files)

    mods = [
        {
            "domain": row["Domain"],
            "gen": row["GenerationType"],
            "type": row["ModType"],
            "level": row["Level"],
            "name": row["Name"],
            "spawn": [
                (tags[tag], weight)
                for tag, weight in zip(
                    row["SpawnWeight_Tags"], row["SpawnWeight_Values"]
                )
            ],
            "stats": [
                (stats[row[f"Stat{i}"]], tuple(row[f"Stat{i}Value"]))
                for i in range(1, 7)
                if row[f"Stat{i}"] is not None
            ],
        }
        for row in table("Mods")
        if row["GenerationType"] in (PREFIX, SUFFIX)
        and row["Domain"] in set(CLASS_DOMAINS.values())
    ]
    spawn_tags = {tag for mod in mods for tag, weight in mod["spawn"] if weight}

    with (DATA_DIR / "en" / "items.ndjson").open(encoding="utf-8") as file:
        known = {
            item["refName"]
            for item in map(json.loads, file)
            if item["namespace"] == "ITEM"
        }

    # base name -> {(domain, tags that decide spawning)}
    signatures = defaultdict(set)
    for base in table("BaseItemTypes"):
        domain = CLASS_DOMAINS.get(classes[base["ItemClass"]])
        if domain is None or base["Name"] not in known:
            continue
        base_tags = {tags[tag] for tag in base["Tags"]}
        base_tags |= templates.tags(base["InheritsFrom"]) | {"default"}
        signatures[base["Name"]].add((domain, frozenset(base_tags & spawn_tags)))

    rows, row_ids = [], {}
    ladders, ladder_ids = [], {}
    groups, group_ids = [], {}
    printed_rows = {}

    def intern(value, pool: list, ids: dict) -> int:
        key = json.dumps(value)
        if key not in ids:
            ids[key] = len(pool)
            pool.append(value)
        return ids[key]

    def printed_row(index: int):
        if index not in printed_rows:
            mod = mods[index]
            lines = printer.lines(mod["stats"])
            row = None
            if lines:
                row = [mod["level"], mod["name"], lines[0]]
                if any(lines[1]):
                    row.append(lines[1])
            printed_rows[index] = row
        return printed_rows[index]

    def group(domain: int, base_tags: frozenset) -> list:
        families = defaultdict(list)
        for index, mod in enumerate(mods):
            if mod["domain"] != domain:
                continue
            weight = next((w for tag, w in mod["spawn"] if tag in base_tags), 0)
            if weight:
                families[mod["gen"], mod["type"]].append(index)

        out = []
        for (gen, _), members in families.items():
            members.sort(key=lambda index: -mods[index]["level"])
            # the order of two tiers with one level is unknown
            if len({mods[index]["level"] for index in members}) != len(members):
                continue
            tiers = [printed_row(index) for index in members]
            if not all(tiers):
                continue
            ladder = [gen, [intern(row, rows, row_ids) for row in tiers]]
            out.append(intern(ladder, ladders, ladder_ids))
        return out

    bases = {}
    for name, found in sorted(signatures.items()):
        if len(found) != 1:
            continue
        signature = next(iter(found))
        if signature not in group_ids:
            group_ids[signature] = len(groups)
            groups.append(group(*signature))
        bases[name] = group_ids[signature]

    return {"bases": bases, "groups": groups, "ladders": ladders, "rows": rows}


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("tables", type=Path)
    parser.add_argument("--files", type=Path)
    args = parser.parse_args()

    data = build(args.tables, args.files or args.tables.resolve().parent / "files")
    out = DATA_DIR / "mod-tiers.json"
    out.write_text(
        json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    counts = ", ".join(f"{len(value)} {key}" for key, value in data.items())
    print(f"{out}: {counts}, {out.stat().st_size} bytes")


if __name__ == "__main__":
    main()
