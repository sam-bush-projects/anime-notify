# AnimeSchedule fixtures

`search-frieren.json` is a real `GET https://animeschedule.net/api/v3/anime?q=frieren` response,
saved on 2027-01-01. Two things were cut: 14 of its 18 shows, and every `description`, which is
text from other sites. Everything else is as it came. It holds no token.

A search with no match, checked the same day with `q=zzzzqqqq`, gives 404 with the text
`Couldn't find anime with these parameters.`

`timetable-<year>-<week>.json` are real `GET https://animeschedule.net/api/v3/timetables/sub?year=…&week=…&tz=UTC`
responses, saved on 2027-01-01 (weeks 45 and 46 of 2026 on 2027-01-02) and cut to a few shows. The entries are as they came.

- Without `tz=UTC`, times come in London local time, with `+01:00` in summer.
- `episodeNumber` is the last episode. `subtractedEpisodeNumber` is the first, only when an entry covers several.
- Delay dates belong to the show, so they stay on later entries. `0001-01-01T00:00:00Z` means none.
- A week with no timetable gives 404 with the text `Timetable data for this year/week does not exist.`
