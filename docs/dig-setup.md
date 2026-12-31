# Turning the dig on

What the owner does once, before the first dig. Until it is done, every dig is refused with a plain message and nothing is spent. The reasons are in [ADR 0006](adr/0006-the-dig.md), decisions 5 and 6.

The dig is the only part of the app that costs money. Two locks keep it at $20 a month: the app's own ledger, and a limit at the model provider that does not depend on the app.

## Once

The app must be live first ([putting the app live](deploy.md)). The provider is Anthropic, and the pages below are in its [Console](https://platform.claude.com/), read on 2026-12-31.

1. **A workspace for this app alone.** Open [Workspaces](https://platform.claude.com/settings/workspaces) and select **Create workspace**. Not the default one: a limit on the default workspace does not cover everything that is spent in it.

2. **Its limit: $20 a month.** Open [Spend limits](https://platform.claude.com/spending/spend-limits). Under **Workspace limits**, choose the new workspace, then **Set limit** beside **Monthly spend limit**.

3. **A key.** Open [API keys](https://platform.claude.com/keys/api-keys) and select **Create key**. If it offers other ways to connect first, choose **Somewhere else**. For **Linked account**, choose your own name. For **Scope**, choose the new workspace. The key is shown once: copy it, and leave the page open until step 4 is done.

4. **Hand both to the app.** In the main checkout, on the owner's own machine:

   ```sh
   node cli/index.ts dig-setup --remote
   ```

   It asks for the key and shows nothing as it is pasted. The key goes to the Worker's own secret store: no file, log or web address ever holds it. Then it asks for the limit of step 2, and says whether the dig is ready.

The model this app uses needs requests to be kept by the provider for 30 days ([data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)). A dig sends a rough box tens of kilometres across, the names of the states in it, the kinds of place wanted, the walk length and whether the place should be isolated. It never sends Home, a start point, or anything from the place list.

## Changing a setting

The cap, the reserve, the model and its prices change by this command and in no other way. The app shows them and can't change them.

```sh
node cli/index.ts ai-set ai.dig_reserve_usd 6 --remote
```

With no key it lists every setting it can change. Without `--remote` it changes the local database only.

- **`ai.monthly_cap_usd`** is the hard cap. The provider's limit must be at or under it, or every dig is refused. Move the limit at the provider first, then record it with `dig-setup`.
- **`ai.dig_reserve_usd`** is what one whole dig may cost. A dig starts only when this much still fits under the cap. After the first few digs, set it to at least twice the dearest one.
- **`ai.prices`** holds what each model costs and the day the price list was read. A model with no price there is never called.

## When a dig is refused

| The app says | What to do |
| --- | --- |
| The month's money is used | Nothing: it starts again on the 1st, in UTC |
| A dig is already running | Wait for it |
| A dig cost more than one dig may | Look at what it cost (**The last dig**, on the Settings screen), then set `ai.dig_reserve_usd` above that |
| Digs are not set up yet | Step 4: the limit at the provider is not recorded, or no key is in place |
| No state is turned on around here | Turn one on in Settings |

A request that never gets an answer keeps counting for the rest of the month at the most it could have cost. The app can't know what it was billed, so it assumes the worst.

## Taking the key back

Delete it on the [API keys](https://platform.claude.com/keys/api-keys) page. Digs then fail and cost nothing. To place a new one, run step 4 again and press Enter at the limit.
