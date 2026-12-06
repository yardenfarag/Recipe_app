# Ask Pinch: which search grounds a recipe in popular web versions? (PIN-208)

> Researched 6 December 2026, for PIN-65 ("Ask Pinch"). No sign-ups, API keys or paid calls were used.
>
> **Sources:** vendor docs, pricing pages and terms (linked inline and listed at the end); OpenRouter's public models API (`/api/v1/models` and `/endpoints`, no key needed); the Pinch code on `origin/master` (`120518b`); and unauthenticated `curl` probes of Israeli recipe sites from a development machine (not Supabase). Claims are marked **[docs]**, **[probed]**, **[code]** or **[unconfirmed]**.

## The question

A signed-in user types a request ("creamy mushroom pasta for 4", "שקשוקה עם פטה"). Before Pinch writes the recipe, the model should look at the most popular, best-rated web versions of the dish and take inspiration from them (technique, ratios, what reviewers praise), without copying. A later feature will let users find and import real web recipes, ideally with the same search.

Two kinds of option:

- **Search inside the model call:** OpenRouter's web search, run during the chat completion that `generateLlmJson()` already makes.
- **An outside search API:** a general web search API (Brave, Tavily, Exa, Firecrawl, Perplexity, Serper) or a recipe API (Spoonacular, Edamam), called from a new client in `supabase/functions/_shared`.

## Short answer

**Recommendation: search outside the model call, then read the top pages ourselves.**

1. Call a search API for 5 to 8 result URLs, in the language of the ask.
2. Fetch the top 3 to 5 pages in parallel with the existing `fetchHtmlOrRead()` in `webRecipe.ts` (Firecrawl takes over on a 403).
3. Read each page's schema.org `Recipe` JSON-LD: `aggregateRating` (score and number of ratings), ingredients, times, yield, and the site name.
4. Rank by rating count and score, and pass a short summary of the top 3 into an unchanged `generateLlmJson()` call (`invent_text`).

**Search API: Brave Search API first, Tavily as the runner-up.** The pick between them depends on one hands-on Hebrew test (open question 1).

- **Brave**: $5 per 1,000 searches; documented `recipe` and `rating` fields on each result; `search_lang=he`; "Every result comes from Brave's own independent index", so these are not resold Google results. Its weak spot: no `IL` country code. **[docs]**
- **Tavily**: $0.008 per basic search; it is the only one with documented `country=israel` and a strict language filter. Its weak spot: its terms let Tavily train on our queries and results. **[docs]**

**Search inside the model call works, but it is not the right base for v1.**

- OpenRouter has deprecated the `web` plugin and `:online`. Its replacement, the `openrouter:web_search` server tool, is in beta. **[docs]**
- No document says how it behaves with our JSON schema output, the `models[]` fallbacks and `require_parameters: true`. **[unconfirmed]**
- The model decides what to search, and we never see the ratings it saw.
- Each search also adds 10–30k search-result tokens to the bill.
- It hands back citations, not a clean list of URLs. The import follow-up would need its own search anyway.

**Why it comes out this way.** Ratings don't come from search results; they come from the recipe pages. Two Israeli recipe sites carry them in their JSON-LD. Foody showed 4/5 from 30 reviews and 10dakot showed 5/5 from 1,166 ratings on the pages we probed **[probed]**. Once we read the pages ourselves, any search API is just a URL source. So the deciding factors are Hebrew coverage, terms, cost and reuse, not "does the search return ratings".

**Rough cost per ask** (search part only, on top of today's invent call):

- **Outside search:** about **$0.01–0.03**. The search API costs $0.005–0.02, our own page fetches are free, the occasional Firecrawl read is $0.005, and the summary adds 2–4k input tokens on Sol (about $0.004–0.008).
- **Search inside the model call:** about **$0.03–0.09**, because the search results are billed as input tokens.

The arithmetic is in the [comparison](#comparison) and [cost](#cost-per-ask) sections.

**Latency** of the searches was not measured for any option. Vendor claims run from 1–2 s (Serper) to about 4 s (Exa `deep-lite`) per search. Reading the pages is bounded by the slowest page we wait for. Two sample recipe pages took 2.5–2.8 s (Foody) and 0.14–0.17 s (10dakot), three fetches each, from a development machine, not Supabase **[probed]**. So the outside-search path probably adds about 3–6 s before generation starts, but that is a guess until open question 1 measures it.

## Comparison

Prices are per ask, at about 1–3 searches and 3–5 pages read, before today's generation cost. "Ratings" means whether we can judge popularity.

| | **Brave Search API** + our page read | **Tavily** + our page read | **Firecrawl search** + our page read | **Exa** + our page read | **OpenRouter `openrouter:web_search`** (inside the model call) | **Spoonacular / Edamam** |
|---|---|---|---|---|---|---|
| Fits today's code | New `_shared` search client; reading and ranking reuse `webRecipe.ts` **[code]** | Same | Key and HTTP client already exist (`pageReader.ts`) **[code]** | Same as Brave | Adds `tools` to the `generateLlmJson` body; interaction with JSON schema, `models[]` and `require_parameters` is undocumented **[unconfirmed]** | New client; returns its own recipe objects |
| Hebrew / Israel | `search_lang=he` yes; no `IL` in `country` (use `ALL`) **[docs]** | `country=israel` and `language` with `filter_by_language` **[docs]** | `country` takes an ISO code; no language parameter documented **[docs]** | `userLocation` country; no language parameter, multilingual coverage not documented **[docs]** | OpenAI/Anthropic native search takes `user_location` (country `IL`); Exa engine has no language control **[docs]** | No Hebrew documented **[docs]** |
| Ratings / popularity | Result fields `recipe`, `rating` (`ratingValue`, `reviewCount`), `schemas` **[docs]**; page JSON-LD either way | Page JSON-LD only | Page JSON-LD; `rawHtml` can come back in the same call **[docs]** | Page JSON-LD only | Model sees snippets; we don't see ratings | Spoonacular has its own scores; Edamam ratings not documented |
| Search price | $5 / 1k searches **[docs]** | $0.008 / basic search (PAYG) **[docs]** | 2 credits / 10 results; $0.01 at the Hobby top-up rate **[docs]** | $0.007 / `auto` search, +$0.001 / page of text **[docs]** | $0.01 / search request on OpenAI and Anthropic models via OpenRouter **[probed models API]**, plus search tokens | $29–149 / month plans (Spoonacular), $9–399 / month (Edamam) **[docs]** |
| Est. cost per ask | $0.01–0.03 | $0.01–0.03 | $0.015–0.04 | $0.01–0.03 | $0.03–0.09 | n/a (ruled out) |
| Latency | Not stated **[unconfirmed]** | Not stated; `ultra-fast` / `fast` modes exist **[docs]** | Not stated | `deep-lite` "consistent 4-second"; others not stated **[docs]** | Not stated; model may search several times in a row **[docs]** | — |
| Terms | No storing beyond "transient storage"; no AI training on results; attribution optional **[docs]** | Tavily may use and keep our inputs and outputs for training; no attribution clause **[docs]** | "Commercial purposes" only "as expressly authorized"; we already use it **[docs]** | Exa gets a perpetual licence to our inputs and outputs; no copying or displaying "information… obtained from" the service beyond display cache **[docs]** | OpenAI requires prominent, clickable citations when output uses search results; Anthropic says to show citations "as appropriate" after legal review when output is changed **[docs]** | Spoonacular: cache ≤ 1 hour, credit the source; Edamam: logo + link, no caching **[docs]** |
| Reuse for find-and-import | Yes: returns plain URLs for the existing importer | Yes | Yes, and can return the page too | Yes | Weak: URLs only as citations, chosen by the model | No: returns their copy, not the publisher's page |

Ruled out in one line each:

- **Google Custom Search JSON API**: "closed to new customers", ends 1 January 2027. **[docs]**
- **Bing Search APIs**: retired on 11 August 2025 and "decommissioned completely"; Microsoft points to "Grounding with Bing Search as part of Azure AI Agents". **[docs]**
- **Serper (Google results)**: cheapest, at $0.30–1.00 per 1,000. But it resells Google result pages. On 19 December 2025 Google said it had sued SerpApi, a similar service, for "circumventing security measures protecting others' copyrighted content that appears in Google search results". That is a legal risk we don't need. **[docs]**

## Option detail

### A. OpenRouter web search (inside the model call)

**How it is switched on.**

- There are three ways: the `web` plugin, the `:online` model suffix, or the `openrouter:web_search` server tool in `tools`.
- The docs say the plugin and `:online` "are deprecated" and recommend the server tool.
- The server tool is beta: "The API and behavior may change."
- With the server tool, the model decides whether to search and with what query. It can search 0 to N times. `max_total_results` caps the results; `max_uses` reaches only Anthropic's native search. [OpenRouter: web search server tool](https://openrouter.ai/docs/guides/features/server-tools/web-search), [server tools overview](https://www.openrouter.ai/docs/guides/features/server-tools.md) **[docs]**

**Engines.**

- `auto` (the default) uses the provider's native search when there is one, and Exa otherwise. Gemini uses Exa unless `engine: "native"` is set.
- Other engines: `exa`, `firecrawl`, `parallel`, `perplexity`. Prices through OpenRouter:
  - Exa: $0.007 per request, 10 results included.
  - Parallel: $0.001–0.005.
  - Perplexity: $0.005.
  - Firecrawl: $0.005 plus $0.0125 per result.
  - Native: priced by the provider. [OpenRouter: web search](https://openrouter.ai/docs/guides/features/web-search) **[docs]**
- OpenRouter's models API lists `web_search` at **$0.01 per request** for `openai/gpt-6.1-sol`, `openai/gpt-6.2-sol`, `openai/gpt-6-luna`, `anthropic/claude-sonnet-5.5` and `anthropic/claude-haiku-5.5`, and at $0.014 for `google/gemini-3.5-flash`. **[probed, 6 Dec 2026]**
- Per endpoint, some hosts show **no** `web_search` price: Sol on Amazon Bedrock, and Luna on Google and Bedrock. Whether native search runs there, switches to Exa or is skipped is **[unconfirmed]**. The plugin docs say that when a model has no native search, `native` runs without search.

**Native search pricing at the source.**

- OpenAI charges "$10.00 / 1k calls + search content tokens billed at model rates" for reasoning models. [OpenAI pricing](https://developers.openai.com/api/docs/pricing) **[docs]**
- Anthropic charges "$10 USD per 1,000 searches, plus standard token costs for search-generated content". [Anthropic web search tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool) **[docs]**
- So the result text the model reads is billed as input tokens, on top of the per-search fee.
- For the Exa engine, `search_context_size` maps to 5K, 15K or 30K characters per result. Five results at `medium` is about 75K characters, roughly 20k tokens. **[docs + arithmetic]**

**Fit with `generateLlmJson()`** **[code]**

Today's request body sends:

- `response_format: { type: 'json_schema', strict: false }`;
- `models: fallbacks`;
- `provider: { require_parameters: true, data_collection: 'deny' }`;
- `reasoning.effort`.

`invent_text` runs on `openai/gpt-6.1-sol`, with `openai/gpt-6-luna` as the fallback.

- **Structured output.** OpenRouter's structured-outputs page and web search pages say nothing about using both together. **[docs: silent]**
  - The models API lists `tools`, `response_format` and `structured_outputs` for every model we use, but no `web_search_options`. **[probed]**
  - With `require_parameters: true`, adding `tools` limits routing to hosts that support tools *and* JSON schema. Most of our hosts do, by the listing. **[probed]**
  - Whether a beta server-tool loop plus JSON schema gives valid JSON on every host has to be tested. **[unconfirmed]**
- **Fallbacks.**
  - A fallback from Sol to Luna stays on OpenAI native search. A fallback to Sonnet or Haiku switches to Anthropic's search, which has a different index, cost and behaviour.
  - Our own retry after invalid JSON (`InvalidLlmJsonError`) re-runs the whole call, searches included, so a retry pays for the search twice. **[code]**
- **Citations.**
  - Results come back as `url_citation` annotations (`url`, `title`, `content`, `start_index`, `end_index`). [OpenRouter: web search](https://openrouter.ai/docs/guides/features/web-search) **[docs]**
  - Character offsets mean little inside a JSON answer. In practice we would add a `sources` field to the JSON schema and ask the model to fill it.
- **Terms.**
  - OpenAI: "you must show inline citations as prominent, clickable links" when your interface shows web results or information from them. [OpenAI web search guide](https://developers.openai.com/api/docs/guides/tools-web-search) **[docs]**
  - Anthropic: when output is changed or combined before display, "display citations as appropriate based on consultation with your legal team." [Anthropic web search tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool) **[docs]**
  - So Ask Pinch would need to show its sources either way.
- **Hebrew.**
  - Native OpenAI and Anthropic search take `user_location` with a country code, so `IL` is possible. **[docs]**
  - Domain filters exist on some engines, but not on Google native search. **[docs]**
  - None of the docs says anything about Hebrew result quality. **[unconfirmed]**
- **Latency.** Not documented. OpenAI's guide warns that search requests "may take several minutes" for long research and suggests background mode. **[docs]** Today's `invent_text` already runs about 14 s at the median (see `05-llm-per-task.md`). **[code/docs]**

**Verdict.** It is quick to prototype with one extra field in the body, but it is the hardest to control:

- the model picks the queries;
- we can't see or rank by rating;
- the cost grows with the result tokens;
- the beta interaction with JSON and fallbacks is untested;
- the import follow-up can't reuse it.

### B. Brave Search API (recommended)

- **Price.** $5 per 1,000 requests, with $5 of free credit each month, at 50 queries per second. [Brave Search API](https://brave.com/search/api/) **[docs]**
- **Recipe and rating data.** Each web result can carry `recipe` (with `time`, `prep_time`, `cook_time`, `ingredients` and `rating`), `rating` (`ratingValue`, `bestRating`, `reviewCount`) and `schemas` (raw structured data from the page). [Brave API reference: web search](https://api-dashboard.search.brave.com/api-reference/web/search/post) **[docs]**
  - So popularity is often visible before we fetch any page.
  - How often these fields are filled for Hebrew sites is **[unconfirmed]**.
- **Hebrew.** `search_lang` accepts `he`. `country` does **not** list `IL`; `ALL` is the fallback. [Brave API reference](https://api-dashboard.search.brave.com/api-reference/web/search/post) **[docs]** This is the main risk: a Hebrew ask may rank non-Israeli Hebrew pages or English pages first.
- **Terms.** [Brave API terms](https://api-dashboard.search.brave.com/terms-of-service) **[docs]**
  - §3(b)(i): no storing or caching of results "other than transient storage required for operation".
  - §3(b)(xiii): no using results to "create, evaluate, train … or otherwise improve artificial intelligence models".
  - §4(d): attribution is optional.
  - Feeding results into a single generation seems to fall under the licence to "use the Search Results with the Customer Applications" (§3(a)(ii)). The terms don't name grounding explicitly, so it should be confirmed.
  - The import follow-up stores the publisher's page, not Brave's result.
  - Storing rights are sold on "a custom plan". [Brave Search API](https://brave.com/search/api/)
- **Reuse.** It returns plain URLs, so the importer can take them as they are.

### C. Tavily (runner-up)

- **Price.** `basic`, `fast` and `ultra-fast` cost 1 credit; `advanced` costs 2. Pay-as-you-go is $0.008 per credit, monthly plans are $0.0075–0.005, and the first 1,000 credits each month are free. Extract costs 1 credit per 5 pages. [Tavily credits](https://docs.tavily.com/documentation/api-credits) **[docs]**
- **Hebrew.** `country` accepts Israel. `language` takes an ISO 639-1 code, and `filter_by_language: true` makes it a hard filter. `include_domains_mode: prefer` can boost known Israeli recipe sites without excluding others. [Tavily search API](https://docs.tavily.com/documentation/api-reference/endpoint/search) **[docs]** These are the best-documented Hebrew controls of any option.
- **Ratings.** None in results. They come from our own page read.
- **Terms.** [Tavily terms](https://www.tavily.com/terms) **[docs]**
  - §6.5: Tavily "may use and retain Customer Input and Outputs" for training.
  - §9.2: a perpetual licence to Customer Input.
  - No attribution requirement.
  - Our requests to OpenRouter set `data_collection: 'deny'`, and Tavily offers no equivalent in these terms. A user's ask text would go to Tavily.

### D. Firecrawl search

- **Price.** 2 credits per 10 results. "Search with scraping" is billed at scrape rates of 1 credit per page. Hobby is $19 a month for 5,000 credits, and top-ups are $5 per 1,000. [Firecrawl pricing](https://www.firecrawl.dev/pricing) **[docs]**
- **Parameters.** `country` (ISO, default `US`), `location`, `includeDomains`, and `scrapeOptions.formats: ['rawHtml']`, so the JSON-LD can arrive in the same call. No language parameter is documented, and the underlying search engine is not named. [Firecrawl search API](https://docs.firecrawl.dev/api-reference/endpoint/search) **[docs]**
- **Why it is attractive.**
  - `FIRECRAWL_API_KEY`, `callService` and the usage logging already exist in `_shared/extraction/pageReader.ts`, logged at $0.005 per credit. **[code]**
  - It is also the page reader that gets past Mako's 403 (below).
- **Why it is not first.** Hebrew ranking is undocumented, the engine is unknown, and §5.d.1 limits "commercial purposes" to what Firecrawl "expressly authorized". [Firecrawl terms](https://www.firecrawl.dev/terms-of-service) **[docs]** We already accept the same clause for page reads.

### E. Exa

- **Price.** `auto` is $7 per 1,000 searches and `lite` $4, with 10 results included. Page text is $1 per 1,000 pages. There is $10 of free credit each month. [Exa pricing](https://exa.ai/pricing) **[docs]**
- **Features.** `userLocation` and `includeDomains` (up to 1,200). There is no language parameter, and multilingual coverage isn't documented. `contents.summary.schema` can return a per-page JSON summary. [Exa search API](https://docs.exa.ai/reference/search) **[docs]**
- **Terms.** [Exa terms (PDF)](https://exa.ai/terms) **[docs]**
  - §1.2(c): a perpetual, sub-licensable licence to our input and output "to provide, develop and improve" Exa's products.
  - §4.2(a): no copying, displaying or creating "derivative works from… any information… obtained from or through the Services" beyond browser display caching, unless "expressly permitted".
  - That second clause sits awkwardly with generating recipes from results. A Master Subscription Agreement may override it **[unconfirmed]**.
- Exa is also OpenRouter's default engine for models without native search, so option A on a Gemini model is Exa underneath.

### F. Perplexity Search API

- $5 per 1,000 requests, or $1 with `search_type: "fast"`. Up to five queries in one request bill as one unit. It can "filter by domain, language, and date, and bias results by country". [Perplexity pricing](https://docs.perplexity.ai/getting-started/pricing) **[docs]**
- Its terms and Hebrew quality were not reviewed. It is worth a place in the hands-on test because of the $1 fast tier. **[unconfirmed]**

### G. Recipe APIs (Spoonacular, Edamam): ruled out

- **Spoonacular.** $29–149 a month for 1,500–10,000 points a day. [Spoonacular pricing](https://spoonacular.com/food-api/pricing) **[docs]**
  - Caching only with written permission, for "a maximum of 1 hour".
  - Only the id, title and image URL may be stored.
  - No storing of "derived, hashed, or transformed data".
  - Source credit is required.
  - [Spoonacular terms](https://spoonacular.com/food-api/terms) **[docs]**
- **Edamam.** $9–399 a month, 2M+ web recipes. [Edamam recipe API](https://developer.edamam.com/edamam-recipe-api) **[docs]**
  - Attribution (logo + link) is required on every plan, and missing attribution "leads to immediate service suspension".
  - No caching by default.
  - No Hebrew and no ratings documented.
- **Why they lose.** Neither covers Hebrew or Israeli sites. Their "popularity" is their own, not the web's. The no-derived-data and no-cache rules clash with generating from them and with import.

## Israeli recipe sites

Probed on 6 Dec 2026 from a development machine, with a browser User-Agent. **[probed]** "Reachable" means the home page returned 200. No traffic data was checked, so this list does **not** establish which sites are "major". The ticket's examples are marked as found or not found.

| Site | Status | Recipe JSON-LD with `aggregateRating`? |
|---|---|---|
| foody.co.il | 200 | Yes: sample recipe `ratingValue` 4, `reviewCount` 30 |
| 10dakot.co.il | 200 | Yes: sample recipe `ratingValue` 5, `ratingCount` 1166 |
| mako.co.il/food | **403** to our request | Not checked. Needs the Firecrawl reader (`fetchHtmlOrRead` already does this on a 403) **[code]** |
| ynet.co.il/food | 200 | Not checked (no recipe link found on the home page) |
| bishulim.co.il | 200 | Not checked (no recipe link found in the static home page) |
| nikib.co.il | 200 | Sample recipe has no `Recipe` JSON-LD |
| ptitim.co.il | No answer (DNS/connection failed) | The ticket's "Ptitim" was **not found** at this address, and a Hebrew web search found no recipe site by that name |
| alhashulchan.co.il | No answer | Not found |

So the ranking step must work without ratings too. When a page has no `aggregateRating`, it can fall back to the search rank and whether the site is on a small list of known recipe sites.

Also seen: allrecipes.com's `robots.txt` blocks GPTBot, ClaudeBot, PerplexityBot, CCBot and Google-Extended, and the probe got a 402. The code notes that Firecrawl refuses allrecipes.com too. **[probed + code]** So some top English sites will be unreadable for this feature. We should skip them, not route around them.

## Cost per ask

Assumptions: 1–3 searches, 3–5 pages read, `invent_text` on Sol at $2 / $10 per 1M tokens (OpenRouter models API, 6 Dec 2026). The generation itself (about $0.02, `05-llm-per-task.md`) is the same for every option and is left out. Hebrew text costs more tokens per character than English, so Hebrew asks land at the top of each range.

**Outside search + our page read (Brave):**

- Search: 1–3 × $0.005 = $0.005–0.015.
- Page reads: 3–5 with our own fetch, $0. Plus about one Firecrawl read on 403 sites (Mako), at $0.005.
- Extra input for the summary: 3 recipes × about 700 tokens = about 2–4k tokens, × $2/M = $0.004–0.008.
- **Total: about $0.01–0.03.**
- Tavily: the same, with $0.008 per search. Exa: $0.007 per search plus $0.001 per page if we take its text. Firecrawl search: $0.01 per search.

**Inside the model call (OpenRouter server tool, native search on Sol):**

- Search: 1–3 × $0.01 = $0.01–0.03.
- Search content: about 10–30k tokens × $2/M = $0.02–0.06. The token count is an estimate; OpenAI doesn't publish a typical figure.
- **Total: about $0.03–0.09**, and twice that when an invalid-JSON retry runs.

Both are small next to a paid credit. At 1,000 asks a month, the difference is $20–60.

## Open questions

Each could become its own ticket.

1. **Hands-on test (needed before choosing the API).**
   - Get trial keys for Brave, Tavily, Firecrawl search and Perplexity. Their free tiers cover this.
   - Run 20 asks, half Hebrew ("שקשוקה עם פטה", "עוגת גבינה אפויה", "creamy mushroom pasta for 4" and so on).
   - Count, per API: Israeli recipe sites in the top 5, pages with readable `aggregateRating`, and latency at the median and p95.
   - Run it from a Supabase `-preview` function, not a laptop, since Mako-style blocks depend on where the request comes from.
   - Run the same asks through `openrouter:web_search` with our JSON schema and fallbacks, to settle the untested points in option A.
2. **Show sources to the user?** OpenAI's terms require visible links if we use its search. Even with an outside API, showing "Inspired by Foody, 10dakot" is honest and links to the import follow-up. Product decision (Yarden).
3. **Privacy.** Tavily and Exa claim rights to use our queries; Brave doesn't. Is a user's ask text fine to send there? Should the privacy policy (`src/lib/legalDocs.ts`) name the search vendor?
4. **Brave terms on grounding.** Ask Brave sales whether "use with the Customer Applications" covers feeding results to an LLM for one generation, and whether keeping a result URL for the import follow-up counts as "transient". Same question to Exa about §4.2(a), if Exa stays in the running.
5. **Credits.** Does an Ask Pinch generation cost the same credit as an invent today, given the extra $0.01–0.03?
6. **Copying.** What counts as "inspiration, not copying"? A prompt rule plus an eval check that no step is near-verbatim from a source page.
7. **Code shape.** `extractJsonLdBlocks` and `findRecipeJsonLd` in `webRecipe.ts` are private. The ranking step needs them exported or moved, plus a sanitizer for `aggregateRating` (strings like `"5"` and `"1166"` were seen). Read ADR 024 before adding the search client.

## Sources

- OpenRouter, web search (plugin, engines, pricing, annotations): https://openrouter.ai/docs/guides/features/web-search
- OpenRouter, web search server tool (beta, parameters, deprecation of plugin and `:online`): https://openrouter.ai/docs/guides/features/server-tools/web-search
- OpenRouter, server tools overview (`max_tool_calls`, beta): https://www.openrouter.ai/docs/guides/features/server-tools.md
- OpenRouter, structured outputs (`require_parameters`, per-endpoint support): https://openrouter.ai/docs/guides/features/structured-outputs
- OpenRouter models API (probed 6 Dec 2026): https://openrouter.ai/api/v1/models and https://openrouter.ai/api/v1/models/openai/gpt-6.1-sol/endpoints
- OpenAI pricing (web search tool): https://developers.openai.com/api/docs/pricing
- OpenAI web search guide (citations, location, limits): https://developers.openai.com/api/docs/guides/tools-web-search
- Anthropic web search tool (pricing, citations, location): https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool
- Brave Search API (pricing, plans): https://brave.com/search/api/
- Brave Search API reference, web search (fields, `country`, `search_lang`): https://api-dashboard.search.brave.com/api-reference/web/search/post
- Brave Search API terms of service: https://api-dashboard.search.brave.com/terms-of-service
- Tavily API credits: https://docs.tavily.com/documentation/api-credits
- Tavily search API reference: https://docs.tavily.com/documentation/api-reference/endpoint/search
- Tavily terms: https://www.tavily.com/terms
- Firecrawl pricing: https://www.firecrawl.dev/pricing
- Firecrawl search API reference: https://docs.firecrawl.dev/api-reference/endpoint/search
- Firecrawl terms of service: https://www.firecrawl.dev/terms-of-service
- Exa pricing: https://exa.ai/pricing
- Exa search API reference: https://docs.exa.ai/reference/search
- Exa terms of service (PDF): https://exa.ai/terms
- Perplexity API pricing (Search API): https://docs.perplexity.ai/getting-started/pricing
- Serper (pricing, terms): https://serper.dev/ and https://serper.dev/terms
- Google, legal action against SerpApi: https://blog.google/technology/safety-security/serpapi-lawsuit/
- Google Custom Search JSON API (closed to new customers, ends 1 Jan 2027): https://developers.google.com/custom-search/v1/overview
- Microsoft, Bing Search API retirement: https://learn.microsoft.com/en-us/lifecycle/announcements/bing-search-api-retirement
- Spoonacular pricing and terms: https://spoonacular.com/food-api/pricing and https://spoonacular.com/food-api/terms
- Edamam recipe API: https://developer.edamam.com/edamam-recipe-api
- Pinch code: `supabase/functions/_shared/llm/llmClient.ts`, `supabase/functions/_shared/extraction/webRecipe.ts`, `supabase/functions/_shared/extraction/pageReader.ts`; `docs/research/05-llm-per-task.md`; ADRs 013 and 015
