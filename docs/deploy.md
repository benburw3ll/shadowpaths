# Putting the app live, and the way back

What the owner does once, then every time. This page holds no address, id or key, and none belongs in it: the repo is public ([ADR 0002](adr/0002-public-repo-and-private-data.md)). The reasons behind the steps are in [ADR 0001](adr/0001-stack-and-hosting.md).

Run every command in the main checkout, on `main`, on the owner's own machine. `node cli/index.ts <name>` works in any terminal; `pnpm sp <name>` is the same thing where pnpm is on the path.

## Once

1. **The private folder.** Make a folder outside every checkout, then tell git where it is. The path stays in this checkout's own git config and is never pushed.

   ```sh
   git config --local shadowpaths.private-dir "<folder>"
   ```

2. **Cloudflare.** Sign in from the terminal. A browser window opens.

   ```sh
   node node_modules/wrangler/bin/wrangler.js login
   ```

   If the account has never had a Worker, open **Workers & Pages** in the dashboard once and choose the account's `workers.dev` name.

3. **The hosted side.**

   ```sh
   node cli/index.ts cloud-setup
   ```

   It makes the database, writes `deploy.json` into the private folder, then asks for three values. Nothing shows as you type. Give the address you will sign in with for `OWNER_EMAIL`, and press Enter to skip the other two: step 5 makes them.

4. **The first deploy.**

   ```sh
   node cli/index.ts deploy
   ```

   It ends by printing the app's address. The app is live and closed: until all three values are placed, it answers 403 to everyone, the owner included.

5. **The sign-in in front.** In the Cloudflare dashboard:

   1. Open **Workers & Pages**, this Worker, then its **Security** tab, and select **Enable access**. In the form, choose **All traffic**, not **Previews only**.
   2. The policy must let in one person. Under **Authentication policy**, add one policy with the action **Allow** and one rule: **Emails**, the owner's own address. The list offers only the policies the account has already: to make one, open **Zero Trust**, **Access controls**, **Policies** and select **Add a policy**, then come back. The ready-made choices (**Cloudflare account**, **Email domain**) let in more than that, so do not use them. No second policy, and no **Bypass** or **Service Auth** policy. **Session duration** is how long a sign-in lasts before the app asks again. Select **Apply Access**.
   3. On the same tab, select **Manage in Zero Trust** and open this application. Under **Additional settings**, copy the **Application Audience (AUD) Tag**. The team's domain is the team name followed by `.cloudflareaccess.com`. It is the host of the sign-in page that the app's address now sends a stranger to.

   The dashboard was read on 2027-01-01. Its names move: look for the Worker's own page for Access if a tab here is gone.

6. **The other two values.** Run `node cli/index.ts cloud-setup` again. Give `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`, and press Enter to skip the one that is there already.

7. **Look at the door from both sides.** Open the address in a private window: it must ask for a sign-in, and another address must be refused. Then sign in as the owner: the app opens and asks for Home.

8. **The phone.** Open the address in the phone's browser, sign in, and add the app to the home screen (iPhone: Share, **Add to Home Screen**; Android: the menu, **Install app**). It must open full screen under its own name and icon. That proves the manifest loads behind the sign-in, which no test here can.

## After the first deploy

The app is live and holds no places. These fill it, in this order. None of them is needed for the app to open, so each can wait for its day.

1. **The drive-time key,** before any place is loaded, so that no drive has to be worked out twice. Make a free account at the drive-time service, then place its key. [What the service allows and asks for](notes/drive-time-service.md) has the sign-up page and the quotas.

   ```sh
   node cli/index.ts secret ORS_API_KEY
   ```

   Without it every drive time is an estimate and is marked as one. If places were loaded first, open **Settings**, **Drive times** and select **Try the estimates again**.

2. **The places already known.** Write the seed file by [its format](seed-format.md) and keep it in the private folder. Look first, then load it, then add its names to the list the hooks refuse.

   ```sh
   node cli/index.ts seed-load "<file>" --remote --dry-run
   node cli/index.ts seed-load "<file>" --remote
   node cli/index.ts seed-terms "<file>"
   ```

   Then open **Places**, **Places you already knew**, and tick the ones that were walked.

3. **The states.** Turn on each state to look in under **Settings**, **States**. Then load it, one source at a time; `<state>` is its two letters. The first pull downloads the state's map, a few hundred MB, and the others use the same file.

   ```sh
   node cli/index.ts sources-pull padus <state> --remote
   node cli/index.ts sources-pull osm <state> --remote
   node cli/index.ts sources-pull wikidata <state> --remote
   node cli/index.ts sources-pull nrhp <state> --remote
   ```

   A pull that says it stopped for the day is run again, with the same words, after midnight UTC. Drive times for the new places are worked out while the **Ask** tab is open, or under **Settings**, **Drive times**.

4. **The dig,** last, because it costs money and its finds are matched against the list. [Turning the dig on](dig-setup.md) has the steps.

## Every time

```sh
node cli/index.ts deploy
```

It runs seven steps, and the first that fails stops it:

1. The checkout is clean, on `main` and level with `main` on GitHub.
2. `pnpm check` passes.
3. The ids of `deploy.json` are joined to the built config in `dist/`, which git ignores.
4. It prints the time in UTC. **That is the restore point: keep it until the new version has proved itself.**
5. The hosted migrations are applied.
6. The Worker is deployed.
7. The live app is asked for `/api/v1/health` with no sign-in, and must turn the request away.

If step 5 fails, nothing was deployed. If step 6 fails, the Worker that was live still is, on a database that has moved on: put right what wrangler says and deploy again.

## A key

```sh
node cli/index.ts secret <NAME>
```

It asks for the value, shows nothing and hands it to the Worker's own store. `ORS_API_KEY` is the drive-time service's key, and `MODEL_API_KEY` is the key the dig uses. Never type a value after the name: a command line is kept in the terminal's history.

## Going back

**To a minute of the last 7 days.** This is the first way back, and no copy leaves Cloudflare. It writes over the database in place, and every change since that minute is gone.

```sh
node node_modules/wrangler/bin/wrangler.js d1 time-travel restore shadowpaths --config wrangler.jsonc --timestamp "<the restore point>"
```

It prints the bookmark the database was at before, and restoring to that bookmark undoes it. Going back past a migration leaves the live Worker ahead of its database, so deploy again after it. The deploy applies the migration again: if the migration was the fault, get a new one merged first.

**To an export.** Make one before a migration that changes rows, and whenever a copy should outlive the 7 days. While it is made, the app waits.

```sh
node cli/index.ts export
```

It asks for a passphrase twice, seals the whole database into one file in the private folder and deletes the plain copy. A lost passphrase is a lost export.

Practise the way back, so that it is known to work before it is needed:

```sh
node cli/index.ts restore-local <file>
```

It opens the export into a fresh local database, prints how many rows each table has, and deletes that database again. With `--keep` it stays in the private folder in plain text, to look at: delete it afterwards. There is no command that loads an export into the hosted database.
