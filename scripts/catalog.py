"""Build the compact artist index from the three CSV files documented in README.

Usage: catalog.py songs.csv genres.csv tracks.csv
Each track is [title, YouTube ID or "", features, Spotify track ID or "", release year or 0].
"""
import ast
import csv
import json
import re
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path


def norm(text):
    return ''.join(c for c in unicodedata.normalize("NFD", text.lower()) if c.isalnum())


with open(sys.argv[2], encoding="utf-8-sig") as source:
    genres = {norm(row["artists"]): ast.literal_eval(row["genres"]) for row in csv.DictReader(source)}

# Additional scene labels for artists missing from the genre snapshot.
for line in """
uk hip hop:Dave
house:Fred again..|James Hype|Purple Disco Machine|Kenny Dope|Vintage Culture|Majestic|D.O.D|James Carter|Shouse
edm:Imanbek|Prezioso|W&W|INNA
phonk:Kordhell|INTERWORLD|DVRST
k-pop:NewJeans|LE SSERAFIM|Jung Kook|Jimin|IVE|ENHYPEN|TAEYEON
j-pop:YOASOBI|Fujii Kaze|Ado|Vaundy|ARASHI|Mr.Children|BUMP OF CHICKEN|OFFICIAL HIGE DANDISM|back number
afrobeats:Wizkid|CKay|Davido|Rema|Ruger
indie pop:JVKE|PinkPantheress|BoyWithUke|Hotel Ugly|Vacations|Eyedress|Em Beihold|Beach Weather|d4vd|Nicky Youre|Stephen Sanchez
country:Lainey Wilson|Bailey Zimmerman|The Chicks|Bobby Helms
rock:Joan Jett & the Blackhearts|Allman Brothers Band|Måneskin|Die Ärzte|Dewa 19
hip hop:Outkast|$uicideboy$|Yeat|Central Cee|Latto|Nardo Wick|LUCKI|1nonly|D-Block Europe|Flowdan|Bootie Brown|Connor Price|Blxst
r&b:Silk Sonic|R. Kelly|Rag'n'Bone Man|Montell Fish
latin pop:Aitana|Ana Mena|Anahí|Lasso|Kenia OS|RBD|Sofía Reyes|Thalia|Kany García|Ángela Aguilar|Maria Becerra
reggaeton:Arcángel|Bizarrap|Quevedo|Blessd|Cris Mj|Jhayco|Jay Wheeler|Maldy|Kevin Roldan|Ñengo Flow|Ryan Castro|Tego Calderón
regional mexican:Peso Pluma|Grupo Frontera|Ivan Cornejo|Eden Muñoz|Oscar Maydon|Los Dos Carnales|Grupo Marca Registrada|Gabito Ballesteros
bollywood:Neha Kakkar|Ankit Tiwari|Pritam|Tanishk Bagchi|Jubin Nautiyal|Atif Aslam|Amaal Mallik|Armaan Malik|Mithoon|Tulsi Kumar|B Praak|Badshah|Guru Randhawa|Darshan Raval|Palak Muchhal
punjabi pop:AP Dhillon|Sidhu Moose Wala|Diljit Dosanjh|Karan Aujla|Gurinder Gill|Shubh
french hip hop:Gazo|Ninho|Niska|Nekfeu|PNL|Damso|SCH|Orelsan|Jul|Naps|GIMS|Lomepal|SDM
german hip hop:Apache 207|Gzuz|Haftbefehl|Bushido|Kontra K|Sido|Ufo361|Kool Savas|RAF Camora|Capital Bra
sertanejo:Marília Mendonça|Zé Neto & Cristiano|Ana Castela|Maiara & Maraisa|Zé Felipe|Murilo Huff|Jorge & Mateus|Henrique & Juliano
""".strip().splitlines():
    tag, names = line.split(':')
    for name in names.split('|'):
        genres[norm(name)] = [tag]

def spotify_id(uri):
    match = re.fullmatch(r'(?:spotify:track:)?([A-Za-z0-9]{22})', uri or '')
    return match[1] if match else ''


def base_title(title):
    """Drop remaster notes, which only get in the way of search and de-duplication."""
    return re.sub(r'\s+(?:-\s+|[(\[])(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed)?\b[^)\]]*[)\]]?$', '', title, flags=re.I).strip()


def feature_row(row):
    features = [round(float(row["tempo"] or 0))] + [
        round(float(row[k] or 0)*10) for k in ("energy", "acousticness", "danceability", "instrumentalness")]
    return features if features[0] else []


# The track snapshot supplies release years and thousands of extra artists.
MIN_POPULARITY = 50
years, extra = {}, defaultdict(list)
with open(sys.argv[3], encoding="utf-8-sig") as source:
    for row in csv.DictReader(source):
        lead, song, year = ast.literal_eval(row["artists"])[0], base_title(row["name"].strip()), int(row["year"])
        popularity, pair = int(row["popularity"]), (norm(lead), norm(song))
        years[row["id"]] = year
        # Reissues carry later dates, so the earliest listing is the best estimate.
        years[pair] = min(year, years.get(pair, year))
        if popularity >= MIN_POPULARITY and all(pair) and len(song) <= 105 and spotify_id(row["id"]):
            extra[lead].append((popularity, song, row["id"], feature_row(row)))

artists = defaultdict(list)
with open(sys.argv[1], encoding="utf-8-sig") as source:
    for row in csv.DictReader(source):
        name, song = row["Artist"].strip(), row["Track"].strip()
        video = re.search(r'[?&]v=([\w-]{11})(?:&|$)', row["Url_youtube"], re.ASCII)
        if not video or not norm(name) or not norm(song) or len(song) > 105:
            continue
        title = row["Title"]
        if norm(name) not in norm(title + ' ' + row["Channel"]):
            continue
        core = re.split(r' [(\[]| - | feat\.', song, flags=re.I)[0]
        if not norm(core) or norm(core) not in norm(title):
            continue
        if re.search(r'\b(karaoke|reaction|tutorial|full album|shorts|cover by)\b', title, re.I):
            continue
        if row["official_video"] != "True" and row["Licensed"] != "True":
            continue
        features = [round(float(row["Tempo"] or 0))] + [
            round(float(row[k] or 0)*10) for k in ("Energy","Acousticness","Danceability","Instrumentalness")]
        track_id = spotify_id(row["Uri"])
        year = years.get((norm(name), norm(base_title(song)))) or years.get(track_id, 0)
        artists[name].append((row["official_video"] == "True", float(row["Views"] or 0), song, video[1], features if features[0] else [], track_id, year))

output = []
for name, songs in sorted(artists.items()):
    tracks, seen = [], set()
    for _, views, title, video, features, track_id, year in sorted(songs, reverse=True):
        if norm(title) in seen or video in seen:
            continue
        seen.update([norm(title), video])
        tracks.append([title, video, features, track_id, year])
        if len(tracks) == 8:
            break
    peak = max(s[1] for s in songs)
    depth = 90 - 10 * sum(peak >= n for n in (100000, 500000, 1000000, 5000000, 10000000, 50000000, 100000000, 500000000))
    output.append([name, genres.get(norm(name), [])[:10], depth, tracks])

known = {norm(name) for name, _, _, _ in output}
for name, songs in sorted(extra.items()):
    tags = genres.get(norm(name), [])
    # Without a style label an artist cannot be matched to anything.
    if norm(name) in known or not tags:
        continue
    known.add(norm(name))
    tracks, seen = [], set()
    for popularity, title, track_id, features in sorted(songs, reverse=True):
        if norm(title) in seen:
            continue
        seen.add(norm(title))
        tracks.append([title, "", features, track_id, years[(norm(name), norm(title))]])
        if len(tracks) == 4:
            break
    peak = max(s[0] for s in songs)
    output.append([name, tags[:6], max(5, min(90, round((95 - peak) * 1.6))), tracks])

Path("public/artists.json").write_text("[\n" + ",\n".join(
    json.dumps(a, ensure_ascii=False, separators=(',', ':')) for a in output
) + "\n]\n", encoding="utf8")
print(len(output), sum(len(t) for _, _, _, t in output), sum(bool(g) for _, g, _, _ in output))
