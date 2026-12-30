# MHA: Your Story — Portrait Vote

A fan poll for Dsar’s *My Hero Academia: Your Story* world on Voyage. Browse 163 characters, compare their full portraits, and choose a favorite for each outfit. Gen 1 is the original art, Gen 2 is the 12.14 redesign, and Gen 3 is the 12.18 update that ages the cast up three years. Gen 3 is available for 224 of the 337 outfits.

## Voting

Voting ends at midnight Mountain time (UTC-7) as December 29, 2026 ends. The site locks itself at that moment (`CLOSES` in `config.js`) and then shows only the winners, counted from `data/final-results.json`.

Open a character, select an outfit and tap **Vote Gen 1**, **Vote Gen 2**, or **Vote Gen 3** where available. Each browser gets one vote per outfit. Choosing another generation replaces that vote. On a keyboard, use 1, 2, or 3 to vote, [ and ] to switch outfits, and the left and right arrow keys to move between characters.

This browser stores a random voter ID and your choices in local storage. Clearing site data or switching browsers loses access to that ID. The poll uses no accounts. The voting sheet stores only the random ID, outfit ID, generation, and update time.

Before launch the site shows your own picks. When you next open the site in the same browser after launch, it sends those saved votes. Failed submissions stay on the device for retry. Live results refresh about once a minute while the tab is visible. An unvoted outfit or a tie gives no generation a win.

## For Dsar

Publish the root of `main` with GitHub Pages. Follow the [voting setup guide](apps-script/README.md) to create the private Google Sheet, deploy the Apps Script web app, and set `VOTE_API` in `config.js`. Leave it empty for local-only voting.

There is no build step. For a local preview, run `python -m http.server 8790` in the repo root and visit [localhost:8790](http://localhost:8790/). Use a separate test deployment if you want to avoid sending local test votes to a configured live poll.

A fan project for the Voyage world My Hero Academia: Your Story. Not affiliated with Kohei Horikoshi, Shueisha, Bones or Latitude.
