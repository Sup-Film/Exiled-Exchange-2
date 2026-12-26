# Data Parser

See [main.py](./src/main.py) for the main entry point. This should be ran from the dataParser folder with the following command:

```bash
python ./src/main.py
```

You can use `--help` to see all options. Running with images will take forever so keep that in mind.

## Developing

This parser comes from the original Exiled Exchange 2. Set `--main-repo-path` when you run all of it, because the default points to a folder on the original author's computer.

This fork adds two scripts. Both read game tables exported as JSON.

- `add_missing_items.py` adds items that exist in the game but not in `items.ndjson`. You can run it again safely.
- `mod_tiers.py` builds `mod-tiers.json`, the list of modifier tiers for each base type.

The renderer rebuilds its index files when you run `npm run dev` or `npm run build`.
