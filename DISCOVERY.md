# OffShuffle discovery quality

## What the current release measures

Run `node scripts/discovery.test.mjs` with Node 24. The comparison uses the same 50 artists, each as an artist seed and as a song seed, with empty feedback in Balanced mode. These are repeatable ranking checks. They do not measure satisfaction or guarantee video availability.

| Measure | Previous ranking | Revised ranking |
| --- | ---: | ---: |
| Sets with five different artists | 100/100 | 100/100 |
| Distinct recommended artists across 500 slots | 253 | 254 |
| Slots carrying a YouTube ID | 500 | 490 |
| Explanations based only on broad genre | 9 | 8 |

The revised ranking gives less weight to a video ID, rewards specific shared styles, and gives each input a chance to influence a mixed set. Depth is estimated. Editorial artist traits describe tendencies and should not be interpreted as measured properties of every recording. Sienna Spiro and the newer soul selections use Spotify track identifiers for direct links. Their style labels are editorial. A recording without a video ID may need a search or a linked provider.

## Next priorities

1. **Keep search current.** Add an artist and track metadata service with provider IDs, alternative names, release dates, a cache and provider rate limits. Display possible matches with artist, title and release when ambiguous. Keep local search available during outages. Test new releases, diacritics, common names, collaborations and misspellings weekly. Measure how often a search reaches the intended artist in the first three results. [Spotify’s search client](https://github.com/spotify/spotify-web-api-ts-sdk/blob/main/src/endpoints/SearchEndpoints.ts) distinguishes item types and markets. Verify API terms and quotas before relying on any provider for catalog expansion.
2. **Measure whether people like the picks.** Have listeners compare two unlabeled sets for each seed and mark relevant, surprising and already familiar songs. Track saves per five picks alongside skips, failed starts, artist coverage and repeated artists. Split by new versus returning listeners and by genre. Compare against the current release before changing weights. [Recommenders evaluation methods](https://github.com/recommenders-team/recommenders/blob/main/recommenders/evaluation/python_evaluation.py) include ranking quality, diversity, novelty, serendipity and catalog coverage.
3. **Make playback trustworthy.** Check availability by market through supported APIs, distinguish a verified provider link from an in-app playable track, and let listeners choose a playable-only mix. Test unavailable videos, disabled embedding, missing keys and slow networks. Measure successful starts for each provider separately.
4. **Give listeners more control.** Add undo for feedback, a hidden-artists list and a private session that leaves taste unchanged. Offer separate controls for “skip for now” and “less like this.” [ListenBrainz](https://github.com/metabrainz/listenbrainz-server/blob/master/docs/users/api/recommendation.rst) separates recording recommendations from feedback. Keep feedback local by default and request approval before adding hosted analytics or changing storage.
5. **Scale only when evidence supports it.** With consent and enough listening history, compare collaborative candidates with the current content-based baseline. Preserve cold-start discovery for first visits and underrepresented artists. [Spotify’s Annoy documentation](https://github.com/spotify/annoy) describes vector retrieval at large scale. At this catalog size, measuring relevance and provider coverage comes first.
