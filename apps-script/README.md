# Turn on community voting

Keep the voting spreadsheet private. The public web app accepts votes and returns counts. Players need only the site link.

## 1. Check the character list

Publish the site from the root of the `main` branch on GitHub Pages. Open the [published character list](https://dsar-voyage.github.io/MHA-portrait-vote/data/characters.json) and check that each character has an `outfits` list. The script reads this file to check which generations are available for each outfit. It remembers that list for up to six hours, so new portraits may take that long to become votable. To make them votable at once, run **setup** again in the script editor (step 2.6); it keeps the votes.

## 2. Create the sheet and script

1. Sign in to the Google account that will own the poll. Go to [Google Sheets](https://sheets.google.com) and click **Blank spreadsheet**.
2. Give the spreadsheet a name such as **MHA Portrait Vote**. Leave sharing set to **Restricted**.
3. In the sheet, click **Extensions → Apps Script**.
4. In the script editor, click **Code.gs**, select all the sample code, and replace it with the entire contents of [Code.gs](Code.gs) from this folder.
5. Click **Save project**. If prompted, name the project **MHA Portrait Vote**.
6. In the function menu beside **Run**, select **setup**, then click **Run**. This connects the script to this spreadsheet.
7. If prompted, click **Review permissions**, choose the account that owns the sheet, review the requested spreadsheet and external request permissions, and click **Allow**. If Google shows an unverified app warning, check that the project is the one you just created and that you trust the code. For your own project, use **Advanced → Go to MHA Portrait Vote (unsafe)** to reach the permission screen.
8. Wait for **Execution completed**. Return to the spreadsheet and check for a tab named **votes** with the headings `voter`, `character`, `gen`, and `updated`. Leave that row and the tab name in place. The original blank sheet can stay.

## 3. Deploy the web app

1. Return to the Apps Script tab. Click **Deploy → New deployment**.
2. Click the gear next to **Select type**, then choose **Web app**.
3. Enter a description such as **Portrait voting**.
4. Set **Execute as** to **Me**.
5. Set **Who has access** to **Anyone**. This must allow signed-out visitors. If your organization hides that option, use an account that allows public web apps.
6. Click **Deploy** and complete any authorization prompt using the same account.
7. Under **Web app**, copy the **Web app URL** ending in `/exec`. Click **Done**.
8. In a private browser window, paste that URL, add `?action=tally` at the end, and open it. You should see JSON with `updated` and `totals`. An empty `totals` object is correct for a new poll. Once votes arrive, each entry in `totals` uses an outfit ID such as `izuku-midoriya/casual`. If a sign-in screen appears, check **Who has access**.

## 4. Connect the site

1. Open [config.js](../config.js) in the repo root. Paste the web app URL between the empty quotes. Use just the URL ending in `/exec`, without the test query.

   ```js
   export const VOTE_API = "https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec";
   ```

2. Publish the changed `config.js` to the root of `main`. Once Pages updates, reload the site. The local-only banner should disappear.
3. Pick a portrait. Check that a row appears on **votes** with the outfit ID in the `character` column. Change the pick for that same outfit in the same browser and check that the row changes. Voting on a different outfit creates a separate row. These are real votes, so leave your preferred portraits selected.

Each browser keeps its random ID and picks locally. Unsynced picks are sent when the site next opens with the URL configured. The browser retries failed picks when it comes back online or reloads, and players can click **Retry**. Other visitors see updated totals within about a minute. Clearing browser data loses access to earlier picks. This lightweight fan poll cannot prevent votes from multiple browsers.

## Updating the script later

Replace the code in the same project and save. Click **Deploy → Manage deployments**, select the existing deployment, then click **Edit** (the pencil). Choose **New version** under **Version** and click **Deploy** to keep the same URL.
