"""Add scripts/recent-artists.json to the artist index.

Usage: recent.py (catalog.py also applies it after a full rebuild)
Each line is [artist, tags, depth, [[title, Spotify track ID, release year or 0], ...]].
Artists already in the index only gain the tags and songs they lack.
"""
import json
import re
import unicodedata
from pathlib import Path

INDEX, RECENT = Path("public/artists.json"), Path(__file__).with_name("recent-artists.json")


def norm(text):
    return ''.join(c for c in unicodedata.normalize("NFD", text.lower()) if c.isalnum())


def core(title):
    return norm(re.split(r' [(\[]| - | feat\.', title, flags=re.I)[0]) or norm(title)


def add_recent(index):
    listed = {norm(entry[0]): entry for entry in index}
    for name, tags, depth, songs in json.loads(RECENT.read_text(encoding="utf8")):
        entry = listed.get(norm(name))
        if not entry:
            entry = listed[norm(name)] = [name, [], depth, []]
            index.append(entry)
        entry[1] += [tag for tag in tags if tag not in entry[1]]
        titles, ids = {core(track[0]) for track in entry[3]}, {track[3] for track in entry[3] if len(track) > 3}
        entry[3] += [[title, "", [], track_id, year] for title, track_id, year in songs
                     if core(title) not in titles and track_id not in ids]
    return index


def write(index):
    INDEX.write_text("[\n" + ",\n".join(
        json.dumps(entry, ensure_ascii=False, separators=(',', ':')) for entry in index
    ) + "\n]\n", encoding="utf8")


if __name__ == "__main__":
    index = add_recent(json.loads(INDEX.read_text(encoding="utf8")))
    write(index)
    print(len(index), "artists", sum(len(entry[3]) for entry in index), "songs")
