# Faust Pixel

Faust Pixel is a local editorial workspace for discovering, researching, and developing video ideas from premise to publication.

Discover starts with an empty brief, observation, interest, or constraint. Projects starts with an existing idea or draft. Commissioning a candidate links the resulting project to the original discovery records, including its evidence, experiments, feedback, and AI run history.

## Run locally

Install Node.js 24 or later, then run:

```sh
npm ci
cp -n .env.example .env
npm start
```

Open [the local workspace](http://127.0.0.1:3000). The server binds to loopback. It stores projects, revisions, source references and run history in SQLite under `data/`. Set `FAUST_PIXEL_DATA` to use another directory.

The starter configuration selects Gemini. Set `GEMINI_API_KEY` in `.env`, restart Faust Pixel, and use **Help → Connect Gemini → Test AI connection**. The default model is `gemini-3.5-flash-lite`. To change it, edit `GEMINI_MODEL`. [Create a Gemini API key](https://aistudio.google.com/apikey), [Gemini model catalogue](https://aistudio.google.com/docs/models).

For OpenAI or another Chat Completions-compatible endpoint, set `AI_PROVIDER=openai`, `OPENAI_MODEL`, and the applicable `OPENAI_API_KEY` or `OPENAI_BASE_URL`. Use `FAUST_PIXEL_CONTEXT_TOKENS` to adjust the app's context budget and `FAUST_PIXEL_STREAM=true` for streamed model responses. The app validates the complete response before saving proposals. Search uses separate providers. Crossref and YouTube return metadata leads for review. YouTube search requires `YOUTUBE_API_KEY`. [Gemini generation API](https://aistudio.google.com/api-reference/generate-content), [OpenAI API reference](https://developers.openai.com/api/reference/resources/chat), [Crossref REST API](https://www.crossref.org/documentation/retrieve-metadata/rest-api/), [YouTube search API](https://developers.google.com/youtube/v3/docs/search/list).

The [in-app Help guide](http://127.0.0.1:3000/#help) explains the editorial workflow, where to start, how to use each tool, and how to manage revisions, credentials, and backups.

Manual capture, writing, revision recovery, project development and export are available without a model. An AI action sends selected workspace records, methodology and approved creative memory to the configured provider. The action preselects recent records relevant to its task. Exclude individual records or disable AI context for a project from its settings. Search requests send the text you enter to the selected research provider.

## Editorial knowledge

Faust Pixel registers the original `an idiot explains worksheet.md` as `pillar.an-idiot-explains`. Put the supplied file in the application folder or set `FAUST_PIXEL_WORKSHEET` to its path. The app also recognizes the capitalized filename in Herald's workspace. On first import it checks the 40 numbered sections and initial activation directive, records the source path, and stores the exact UTF-8 contents and SHA-256 digest. Knowledge shows the active hash, section index, operation routing and revision history. Approving an edit creates a new version. Activating an earlier revision restores it for future runs.

Set `FAUST_PIXEL_PROTOCOL` to use a local copy of the v1.1 supplementary protocol. The compiler extracts its creative runtime sections 2, 3, 4, 6 and 7. It also loads the creator profile, shared editorial practice and applicable pillar methodologies. The public repository includes the four separately authored pillar methodologies and shared runtime guidance. The creator's worksheet, specifications, workspace data and credentials are local inputs.

The compiler in [src/methodology.js](src/methodology.js) uses the worksheet's actual sections. Discovery and screening use observation-first methods, curiosity structures and editorial evaluation. Research and experiments use the source, claim and experimental procedures. Comedy, narrative, production and packaging apply their own routes. Deep discovery and research send the full worksheet. Secondary pillars use operation-specific sections. For an open session with several pillars, each pillar receives a separate model request. AI run history records document hashes, section IDs and record IDs.

Approve durable creative preferences in Knowledge to make them eligible for future requests. Project-specific feedback stays with its project or candidate. In a script, select a passage and choose **Review selected text** to request a targeted edit. The review shows the original and editable replacement. Approving a replacement changes only that passage and saves a recoverable revision. Saving it as a separate record is also available if the creator wants to keep options open or the draft has changed.

## Questionnaires and saved research

**Questions** is available in discovery sessions, candidates and projects. Write or revise questions manually, or review a proposal generated from the active pillar methodology. Questions support text, Markdown, choices, numbers, scales, record links, repeatable entries and comparisons. Set a question to appear after an earlier answer or when a choice matches. Leave an answer undecided, mark it inapplicable or dismiss the question as the inquiry changes. Each response records the question revision and preserves earlier answers. Commissioned projects can use inherited questions and answers and save project-specific responses.

**Research** stores searches with a provider, query and reason. Save a search manually, use a candidate’s research question as a query, or accept a search proposal. Run a saved search to retrieve and store metadata leads. Retries link existing records for duplicate results, while query history and provider failures remain visible. Discover lists open searches across workspaces. Commissioning a candidate carries its searches and leads into the project.

Open **Screening** on a discovery candidate after reviewing its sources and open questions. Record a manual decision or ask the creative assistant to propose a revised premise and editorial status. Applying a decision retains the prior premise, rationale, uncertainties and cited record versions. If the candidate or a cited record changes while a proposal is pending, review the updated material before applying it.

Open **Coverage review** on a competitor record to document which material you reviewed, its premise, narrative, comedy and research approach. Record where your proposed investigation can add something and use the competition action to compare selected coverage records. A metadata result establishes a lead for review. The review records your assessment and the material it draws on.

## Production and research

Open **Library** to keep references across projects and study them through a reverse outline. Add observations with timestamps, page or chapter locators, and the kind of material you reviewed. Save techniques with a practice exercise, relevant workflows and optional source reference. Original starter exercises include bibliographic credits. Projects suggest techniques relevant to the open workspace and can link saved entries. A linked reference or technique reaches the model only when you allow AI context for both the entry and the workspace link. Individual observations have their own setting. Run history lists the included library revisions.

In **Comedy** and **Narrative**, give a beat a position, function, purpose and optional script section. Link a setup to its payoff, link a callback to what it recalls, or record a prerequisite. The running-joke tracker collects recurring beats in story order and records escalation and the final payoff. The diagnostic view identifies reversed connections, unresolved setups and shared beat positions. Archive a link or joke to keep it in the record while excluding it from active checks.

Add order and duration to script sections to use them as storyboard scenes and timeline entries. Link shots, editing cues and reference assets to those scenes. The timeline calculates estimated start and end times and shows planned gaps or overlaps. The filming view groups production records by camera setup. Export the planned shots as CSV for use alongside the video editor.

The media library stores images, common video and audio formats, and VTT and SRT subtitle files up to 24 MiB each. Use a local file location or URL reference for larger originals. Reusing an uploaded asset links another project to the same stored file. Track source credit, licence and permission on each asset record. Uploaded assets are excluded from model context by default. Included assets contribute editorial metadata, while file contents and local paths stay in the workspace.

In Research, save creator-provided source text or retrieve the HTML version of an arXiv paper. Add a claim and link an exact quote to its source. The link stays anchored to the original source revision and includes the creator's assessment of how it bears on the claim. The model can receive selected claim passages with their sources. Full article text stays in local storage. Fetching full text depends on an available arXiv HTML version. [arXiv HTML Papers](https://info.arxiv.org/about/reports/2023_arXiv_annual_report.pdf#page=28)

## Publication and analytics

Add a publication record for each published video or derivative. Enter metrics directly or import a CSV in **Publication**. The in-app template uses `start_date`, `end_date`, `collected_at`, optional `segment`, and metric columns. The importer also accepts dated rows using a `Date` header and supported YouTube metric headings. A separately entered date range applies to undated rows. Rows marked `Total` in the `Date` column are skipped to avoid double counting daily rows. Reimporting for the same publication, reporting window, collection date and segment revises changed metrics and leaves identical snapshots alone.

For on-demand YouTube Analytics retrieval, set `YOUTUBE_ANALYTICS_ACCESS_TOKEN` to a read-only OAuth access token with YouTube and YouTube Analytics read access. Save the YouTube video URL on its publication, then choose **Retrieve YouTube Analytics**. The app stores the actual days returned and records the reported metrics as observations. Refresh the local token when it expires. [YouTube Analytics report authorization](https://developers.google.com/youtube/analytics/reference/reports/query)

In **Retrospective**, select a publication and attach its dated analytics snapshots. Record creator satisfaction, what the audience responded to, and what you would change or repeat. The review pins the publication and analytics revisions. When a publication date is available, the review shows the age of each reporting window. Editing a reflection keeps the reviewed evidence until you choose to refresh it. A manual or AI-proposed lesson enters **Knowledge** awaiting approval. Approved lessons become eligible for future model requests according to their scope.

## Workspace backup

Knowledge exports a JSON backup with records, revisions, methodology and media, up to 128 MiB. Restore the JSON in an empty workspace. Use **Download SQLite snapshot** for larger workspaces. To open a SQLite snapshot, place it in a new directory as `faust-pixel.sqlite` and start the app with `FAUST_PIXEL_DATA` set to that directory. Backups can contain unpublished scripts and media.

Faust Pixel supports one local user. GitHub repository visibility applies to the application source. Fully automatic article and competitor verification, scheduled analytics sync, and direct video editing are outside the current workflow.

## Verify

```sh
npm test
```

The functional tests run the application over HTTP and capture requests at a local mock model provider. A checkout with the supplied capitalized worksheet tests the original document text. A public checkout without it tests the same routing and persistence code using a marked test fixture.
