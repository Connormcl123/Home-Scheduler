# Weekend planner

Every Monday, Wednesday and Friday a planner routine picks one fun thing to do: a family outing for the weekend, or a date night. Home shows it under Money as **This weekend**, and on those three days a short show plays by itself, once a day, between 7 AM and 8 PM, while the screen is on (it waits for the morning story to finish). A tap on the card plays it again.

The show has four slides: a hello, the idea (the routine's clip if it sent one, otherwise a sunny emoji scene), the plan, and **Make it a plan?** with:

- **Add to our calendar**: one entry on the wall's own calendar, however often it is tapped.
- A QR code to a phone page with **Add to iPhone calendar** (an .ics file), **Add to Google Calendar**, **Directions** and the place's own page. Like the trip pages, it opens over Tailscale (`TRIPS_PUBLIC_BASE`).

An idea disappears from Home once it has ended. The Pi keeps the last 12.

## How an idea reaches the Pi

The routine runs in the cloud and cannot reach the Pi on the tailnet, so the Pi fetches it:

1. The routine commits the idea as `latest.json` on the `weekend-feed` branch of this repository (and a copy in `history/`).
2. The Pi reads `WEEKEND_FEED_URL` every `WEEKEND_FEED_MINUTES` (30) with `WEEKEND_FEED_TOKEN`.

```
WEEKEND_FEED_URL=https://api.github.com/repos/Connormcl123/home-scheduler/contents/latest.json?ref=weekend-feed
WEEKEND_FEED_TOKEN=<fine-grained token: this repository only, Contents read-only>
```

The PC can also send one directly, with the same token as the TikTok clipper:

```
curl -X PUT http://connor:4174/api/weekend-plan -H "Authorization: Bearer $MIRROR_TOKEN" -H "Content-Type: application/json" --data @latest.json
curl -X PUT http://connor:4174/api/weekend-plan/<id>/video -H "Authorization: Bearer $MIRROR_TOKEN" -H "Content-Type: video/mp4" --data-binary @clip.mp4
```

## The idea's format

```json
{
  "plan": {
    "id": "2027-01-02-manatee-morning",
    "kind": "family",
    "emoji": "🐟",
    "title": "Manatee morning in Fort Pierce",
    "pitch": "One or two sentences on why it suits the family this weekend.",
    "steps": ["Up to four short steps, in order"],
    "start": "2027-01-02T09:00:00-05:00",
    "end": "2027-01-02T12:30:00-05:00",
    "place": "Downtown Fort Pierce",
    "address": "480 N Indian River Dr, Fort Pierce, FL 34950",
    "cost": "$3 a grown-up, kids 5 and under free",
    "weather": "Sunny, high of 74",
    "link": "https://the-place's-own-page",
    "videoUrl": "https://optional clip, mp4, up to 40 MB",
    "posterUrl": "https://optional cover, jpeg, up to 2 MB"
  }
}
```

- `id`: letters, digits, `-` and `_` only. A new id is a new idea; the same id updates it in place (the phone link and calendar entry stay).
- `kind`: `family` or `date`. `start` and `end` carry their offset and must be 30 minutes to 16 hours apart.
- Anything that isn't `https` is dropped. A clip from another host is fetched as a public download; one kept on the feed's own host is fetched with the feed token.

## What the routine does each Monday, Wednesday and Friday

1. Read `history/` on the `weekend-feed` branch so it doesn't repeat a recent idea.
2. Pick the slot: **Monday**, a family outing for the coming Saturday or Sunday; **Wednesday**, a date night or a weekday evening idea (or a second weekend option); **Friday**, the final weekend pick with the forecast.
3. Look for what's on in Port St. Lucie, Fort Pierce, Stuart, Jensen Beach and Jupiter on those dates. It suits a family with a toddler: stroller friendly, mornings or late afternoons around naps, outdoors when the weather allows.
4. Check the hours, price and any holiday closure on the place's own site, and the forecast from the National Weather Service. Leave out anything it can't confirm.
5. Optionally make a 5 to 8 second, 16:9 clip of the scene (no people's faces, no brand logos) and give its https address as `videoUrl`. This uses Higgsfield credits, so it only runs when the account has them.
6. Commit `latest.json` and `history/<id>.json` to `weekend-feed`.
7. Post one line to the main chat: the idea, the day and time, and that it's on the wall.
