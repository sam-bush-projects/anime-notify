# AnimeSchedule fixtures

`search-frieren.json` is a real `GET https://animeschedule.net/api/v3/anime?q=frieren` response,
saved on 2027-01-01. Two things were cut: 14 of its 18 shows, and every `description`, which is
text from other sites. Everything else is as it came. It holds no token.

A search with no match, checked the same day with `q=zzzzqqqq`, gives 404 with the text
`Couldn't find anime with these parameters.`
